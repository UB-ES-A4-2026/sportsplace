-- T44-1 (#441), US-44 CA14-CA15: una valoracion por centro y pedido.
-- La API comprueba participantes, estado recibido y plazo de Madrid.
CREATE TABLE public.valoraciones (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    pedido_id UUID NOT NULL REFERENCES public.pedidos (id),
    centro_autor_id UUID NOT NULL REFERENCES public.centros (id),
    centro_valorado_id UUID NOT NULL REFERENCES public.centros (id),
    autor_usuario_id UUID NOT NULL REFERENCES auth.users (id),
    rol_autor TEXT NOT NULL,
    puntuacion SMALLINT NOT NULL,
    comentario TEXT,
    creada_en TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT valoraciones_rol_autor_valido CHECK (rol_autor IN ('comprador', 'vendedor')),
    CONSTRAINT valoraciones_puntuacion_valida CHECK (puntuacion BETWEEN 1 AND 5),
    CONSTRAINT valoraciones_comentario_valido CHECK (comentario IS NULL OR char_length(comentario) BETWEEN 1 AND 500),
    CONSTRAINT valoraciones_centros_distintos CHECK (centro_autor_id <> centro_valorado_id),
    CONSTRAINT valoraciones_pedido_autor_unica UNIQUE (pedido_id, centro_autor_id)
);

-- US-45 consultara las recibidas por el centro, de mas nuevas a mas antiguas.
CREATE INDEX valoraciones_centro_fecha
    ON public.valoraciones (centro_valorado_id, creada_en DESC);

ALTER TABLE public.valoraciones ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.valoraciones FROM PUBLIC, anon, authenticated;
