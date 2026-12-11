-- T116-1 (#442): avisos de la campana (US-116 CA10 y CA18).
-- Cada aviso es de un centro y ya llega redactado: la API lo crea con
-- crearAviso dentro de la transaccion de la accion que lo provoca (CA19).
-- La limpieza de los avisos de mas de 90 dias (CA12) no entra en el Sprint 3.
CREATE TABLE public.avisos (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    centro_id UUID NOT NULL REFERENCES public.centros (id),
    tipo TEXT NOT NULL,
    texto TEXT NOT NULL,
    enlace TEXT NOT NULL,
    -- Conversacion, pedido...: puede apuntar a tablas distintas, sin FK.
    referencia_id UUID,
    leido_en TIMESTAMPTZ,
    creado_en TIMESTAMPTZ NOT NULL DEFAULT now(),

    -- CA10: lista cerrada del Sprint 3 (US-47 y US-83). Los de US-118 se
    -- anadiran con su historia, en otra migracion.
    CONSTRAINT avisos_tipo_valido CHECK (tipo IN (
        'mensaje_nuevo',
        'pedido_nuevo',
        'pedido_aceptado',
        'pedido_rechazado',
        'pedido_rechazado_sin_unidades',
        'pedido_cancelado',
        'pedido_recibido'
    )),
    CONSTRAINT avisos_texto_valido CHECK (
        char_length(texto) BETWEEN 1 AND 300
        AND texto !~ '^[[:space:]]*$'
    ),
    -- CA10: ruta interna que empieza por «/» (nunca «//», que seria otro dominio).
    CONSTRAINT avisos_enlace_interno CHECK (enlace ~ '^/([^/]|$)')
);

-- CA18: contador de no leidos y lista del centro, de mas nuevo a mas antiguo.
CREATE INDEX avisos_centro_leido_fecha
    ON public.avisos (centro_id, leido_en, creado_en DESC);

-- El cliente consume la API, que comprueba que el aviso es del centro de la sesion.
ALTER TABLE public.avisos ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.avisos FROM PUBLIC, anon, authenticated;
