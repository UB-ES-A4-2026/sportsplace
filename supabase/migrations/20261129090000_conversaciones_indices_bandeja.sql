-- T65-1 (#402), US-65 CA15. Las dos marcas de lectura ya existen en T28-1.
-- El listado y el contador siempre filtran por uno de los centros participantes.
CREATE INDEX IF NOT EXISTS conversaciones_comprador_ultimo_mensaje
    ON public.conversaciones (centro_comprador_id, ultimo_mensaje_en DESC NULLS LAST);

CREATE INDEX IF NOT EXISTS conversaciones_vendedor_ultimo_mensaje
    ON public.conversaciones (centro_vendedor_id, ultimo_mensaje_en DESC NULLS LAST);
