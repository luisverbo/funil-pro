-- ============================================================================
-- ESTÚDIO IA — Ponte do WhatsApp para o Alfred (atendente externo)
-- ----------------------------------------------------------------------------
-- • estudio_contatos.atendente: ana | alfred | humano (padrão ana)
-- • alfred_inbox:  cópia do que a cliente manda nas conversas do Alfred
-- • alfred_outbox: o que o Alfred quer responder (o FunilPro envia pela Meta)
-- O token do WhatsApp continua só no servidor. Só o service role lê/escreve
-- as duas tabelas (RLS ligado, sem policy, sem GRANT para anon/authenticated).
-- Pode rodar mais de uma vez.
-- ============================================================================

-- ─── 1) Quem atende cada conversa ───────────────────────────────────────────
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                 WHERE table_schema = 'public' AND table_name = 'estudio_contatos' AND column_name = 'atendente') THEN
    ALTER TABLE estudio_contatos ADD COLUMN atendente text NOT NULL DEFAULT 'ana'
      CONSTRAINT estudio_contatos_atendente_ck CHECK (atendente IN ('ana', 'alfred', 'humano'));
    -- Quem já estava com o Luís continua com o Luís (nada muda em modo/humano_fixo).
    UPDATE estudio_contatos SET atendente = 'humano' WHERE modo = 'humano';
  END IF;
END $$;

-- atendente e modo andam juntos, mude quem mudar (painel, Ana ou REST).
-- Alfred/humano = modo 'humano' FIXO: todas as travas que já calam a Ana
-- (respostas, retomadas, preferências) valem sem mexer nelas.
CREATE OR REPLACE FUNCTION estudio_sincronizar_atendente()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  v_atendente_mudou boolean := TG_OP = 'INSERT' OR NEW.atendente IS DISTINCT FROM OLD.atendente;
  v_modo_mudou      boolean := TG_OP = 'INSERT' OR NEW.modo IS DISTINCT FROM OLD.modo;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.atendente = 'ana' AND NEW.modo = 'humano' THEN NEW.atendente := 'humano';
    ELSIF NEW.atendente <> 'ana' THEN NEW.modo := 'humano'; NEW.humano_fixo := true; NEW.humano_desde := coalesce(NEW.humano_desde, now());
    END IF;
    RETURN NEW;
  END IF;

  IF v_atendente_mudou THEN
    IF NEW.atendente = 'ana' THEN
      NEW.modo := 'ana'; NEW.humano_fixo := false; NEW.humano_desde := NULL;
    ELSE
      NEW.modo := 'humano'; NEW.humano_fixo := true; NEW.humano_desde := now();
    END IF;
    IF NEW.atendente IN ('ana', 'alfred') THEN NEW.encerrada_em := NULL; NEW.encerrada_motivo := NULL; END IF;
  ELSIF NEW.encerrada_em IS NOT NULL AND OLD.encerrada_em IS NULL THEN
    NEW.atendente := 'humano';                       -- encerrou: ninguém responde
  ELSIF v_modo_mudou THEN
    NEW.atendente := NEW.modo;                       -- Assumir / Devolver / Ana passou para o Luís
  ELSIF NEW.atendente = 'alfred' THEN
    NEW.humano_fixo := true;                         -- nunca volta sozinha para a Ana
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS estudio_contatos_atendente ON estudio_contatos;
CREATE TRIGGER estudio_contatos_atendente BEFORE INSERT OR UPDATE ON estudio_contatos
  FOR EACH ROW EXECUTE FUNCTION estudio_sincronizar_atendente();

-- ─── 2) Caixa de entrada do Alfred ──────────────────────────────────────────
CREATE TABLE IF NOT EXISTS alfred_inbox (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  wa_id          text NOT NULL,
  cliente_nome   text,
  tipo           text NOT NULL DEFAULT 'texto' CHECK (tipo IN ('texto', 'audio', 'imagem', 'documento', 'outro')),
  conteudo_texto text,
  media_path     text,                       -- arquivo no bucket privado estudio-clientes
  criado_em      timestamptz NOT NULL DEFAULT now(),
  lida           boolean NOT NULL DEFAULT false,
  wamid          text UNIQUE                 -- id da mensagem na Meta (sem cópia dobrada)
);
CREATE INDEX IF NOT EXISTS idx_alfred_inbox_novas ON alfred_inbox (criado_em) WHERE NOT lida;

-- ─── 3) Caixa de saída do Alfred ────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS alfred_outbox (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  wa_id          text NOT NULL,
  tipo           text NOT NULL DEFAULT 'texto' CHECK (tipo IN ('texto', 'audio')),
  conteudo_texto text,
  media_path     text,                       -- áudio no bucket privado estudio-clientes
  criado_em      timestamptz NOT NULL DEFAULT now(),
  enviada_em     timestamptz,
  erro           text,
  iniciada_em    timestamptz                 -- trava do envio (nunca sai duas vezes)
);
CREATE INDEX IF NOT EXISTS idx_alfred_outbox_fila ON alfred_outbox (criado_em) WHERE enviada_em IS NULL AND erro IS NULL;

ALTER TABLE alfred_inbox  ENABLE ROW LEVEL SECURITY;
ALTER TABLE alfred_outbox ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON alfred_inbox, alfred_outbox FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON alfred_inbox, alfred_outbox TO service_role;

-- ─── 4) Envio a cada minuto (o banco só chama a rota se houver fila) ────────
CREATE OR REPLACE FUNCTION disparar_alfred_outbox()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE v_segredo text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM alfred_outbox WHERE enviada_em IS NULL AND erro IS NULL) THEN RETURN; END IF;
  SELECT value INTO v_segredo FROM platform_settings WHERE key = 'conteudos_cron_secret';
  PERFORM net.http_get(
    url := 'https://funil-pro.vercel.app/api/cron/alfred-outbox',
    headers := jsonb_build_object('x-funilpro-cron', coalesce(v_segredo, '')),
    timeout_milliseconds := 60000
  );
END;
$$;
REVOKE ALL ON FUNCTION disparar_alfred_outbox() FROM PUBLIC, anon, authenticated;

SELECT cron.unschedule(jobid) FROM cron.job WHERE jobname = 'alfred-outbox';
SELECT cron.schedule('alfred-outbox', '* * * * *', $$SELECT disparar_alfred_outbox()$$);

NOTIFY pgrst, 'reload schema';
