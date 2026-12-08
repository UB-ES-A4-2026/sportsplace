-- T47-1 (#446), US-47 CA3 y CA8: un aviso sin leer por conversacion y destinatario.
ALTER TABLE public.avisos
    ADD COLUMN contador INTEGER NOT NULL DEFAULT 1,
    ADD CONSTRAINT avisos_contador_positivo CHECK (contador >= 1);

-- Los avisos ya leidos se conservan; el siguiente mensaje abre un grupo nuevo.
-- Los tipos de pedido no se agrupan (US-83).
CREATE UNIQUE INDEX avisos_mensaje_no_leido_unico
    ON public.avisos (centro_id, referencia_id)
    WHERE tipo = 'mensaje_nuevo' AND leido_en IS NULL AND referencia_id IS NOT NULL;
