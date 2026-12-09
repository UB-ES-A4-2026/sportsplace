-- T116-1 (#442): tabla avisos, sus restricciones e indice (US-116 CA10 y CA18).
-- Ejecutar con psql -v ON_ERROR_STOP=1 en una base de pruebas aislada,
-- despues de aplicar las migraciones y con un administrador de PostgreSQL.
-- Requiere los roles anon/authenticated de Supabase. Los datos se revierten al terminar.
BEGIN;

DO $tests$
DECLARE
    centro UUID;
    pedido UUID := gen_random_uuid();
    aviso public.avisos%ROWTYPE;
    tipo_valido TEXT;
    texto_malo TEXT;
    enlace_malo TEXT;
BEGIN
    INSERT INTO public.centros (
        nombre, email, localidad, politica_privacidad_aceptada,
        politica_privacidad_aceptada_en
    ) VALUES ('Centro T116-1', 't116-centro@example.invalid', 'Barcelona', TRUE, now())
    RETURNING id INTO centro;

    -- CA18: un aviso nuevo empieza sin leer, con su fecha de creacion.
    INSERT INTO public.avisos (centro_id, tipo, texto, enlace, referencia_id)
    VALUES (centro, 'pedido_nuevo', 'Club Bàsquet Gràcia te ha pedido 4 unidades de «Balones».',
            '/pedidos/' || pedido, pedido)
    RETURNING * INTO aviso;
    IF aviso.leido_en IS NOT NULL OR aviso.creado_en IS NULL OR aviso.id IS NULL THEN
        RAISE EXCEPTION 'un aviso nuevo tiene que empezar sin leer, con id y creado_en';
    END IF;

    -- referencia_id es opcional y no tiene FK (conversacion, pedido...).
    INSERT INTO public.avisos (centro_id, tipo, texto, enlace, referencia_id)
    VALUES (centro, 'mensaje_nuevo', 'Te han escrito.', '/mensajes/' || gen_random_uuid(), NULL);
    INSERT INTO public.avisos (centro_id, tipo, texto, enlace, referencia_id)
    VALUES (centro, 'mensaje_nuevo', 'Te han escrito.', '/', gen_random_uuid());

    -- CA10: los siete tipos del Sprint 3 entran.
    FOREACH tipo_valido IN ARRAY ARRAY[
        'mensaje_nuevo', 'pedido_nuevo', 'pedido_aceptado', 'pedido_rechazado',
        'pedido_rechazado_sin_unidades', 'pedido_cancelado', 'pedido_recibido'
    ] LOOP
        INSERT INTO public.avisos (centro_id, tipo, texto, enlace)
        VALUES (centro, tipo_valido, 'Aviso de prueba.', '/pedidos');
    END LOOP;

    -- CA10: un tipo fuera de la lista cerrada se rechaza.
    BEGIN
        INSERT INTO public.avisos (centro_id, tipo, texto, enlace)
        VALUES (centro, 'pedido_cobrado', 'Aviso de prueba.', '/pedidos');
        RAISE EXCEPTION 'se acepto un tipo fuera de la lista';
    EXCEPTION WHEN check_violation THEN NULL;
    END;

    -- CA10: texto de 1 a 300 caracteres y no solo espacios.
    INSERT INTO public.avisos (centro_id, tipo, texto, enlace)
    VALUES (centro, 'pedido_aceptado', repeat('x', 300), '/pedidos');
    FOREACH texto_malo IN ARRAY ARRAY['', '   ', repeat('x', 301)] LOOP
        BEGIN
            INSERT INTO public.avisos (centro_id, tipo, texto, enlace)
            VALUES (centro, 'pedido_aceptado', texto_malo, '/pedidos');
            RAISE EXCEPTION 'se acepto un texto no valido de % caracteres', char_length(texto_malo);
        EXCEPTION WHEN check_violation THEN NULL;
        END;
    END LOOP;

    -- CA10: el enlace es una ruta interna que empieza por «/».
    FOREACH enlace_malo IN ARRAY ARRAY['', 'pedidos/1', 'https://otro.example/x', '//otro.example'] LOOP
        BEGIN
            INSERT INTO public.avisos (centro_id, tipo, texto, enlace)
            VALUES (centro, 'pedido_aceptado', 'Aviso de prueba.', enlace_malo);
            RAISE EXCEPTION 'se acepto el enlace «%»', enlace_malo;
        EXCEPTION WHEN check_violation THEN NULL;
        END;
    END LOOP;

    -- Campos obligatorios y centro existente.
    BEGIN
        INSERT INTO public.avisos (centro_id, tipo, texto, enlace)
        VALUES (centro, 'pedido_aceptado', NULL, '/pedidos');
        RAISE EXCEPTION 'se acepto un aviso sin texto';
    EXCEPTION WHEN not_null_violation THEN NULL;
    END;
    BEGIN
        INSERT INTO public.avisos (centro_id, tipo, texto, enlace)
        VALUES (gen_random_uuid(), 'pedido_aceptado', 'Aviso de prueba.', '/pedidos');
        RAISE EXCEPTION 'se acepto un aviso de un centro inexistente';
    EXCEPTION WHEN foreign_key_violation THEN NULL;
    END;

    -- CA18: indice (centro_id, leido_en, creado_en DESC).
    IF NOT EXISTS (
        SELECT 1 FROM pg_indexes
        WHERE schemaname = 'public' AND tablename = 'avisos'
          AND indexname = 'avisos_centro_leido_fecha'
          AND indexdef LIKE '%(centro_id, leido_en, creado_en DESC)%'
    ) THEN
        RAISE EXCEPTION 'falta el indice avisos_centro_leido_fecha (centro_id, leido_en, creado_en DESC)';
    END IF;

    IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.avisos'::regclass) THEN
        RAISE EXCEPTION 'avisos tiene que tener RLS activado';
    END IF;
END;
$tests$;

-- Solo accede la API: los clientes de Supabase no leen ni escriben avisos.
SET LOCAL ROLE anon;
DO $tests$
BEGIN
    BEGIN
        PERFORM id FROM public.avisos LIMIT 1;
        RAISE EXCEPTION 'anon pudo leer avisos';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
END;
$tests$;
RESET ROLE;

SET LOCAL ROLE authenticated;
DO $tests$
BEGIN
    BEGIN
        PERFORM id FROM public.avisos LIMIT 1;
        RAISE EXCEPTION 'authenticated pudo leer avisos';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
    BEGIN
        INSERT INTO public.avisos (centro_id, tipo, texto, enlace)
        VALUES (gen_random_uuid(), 'pedido_aceptado', 'Aviso de prueba.', '/pedidos');
        RAISE EXCEPTION 'authenticated pudo crear avisos';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
END;
$tests$;
RESET ROLE;

ROLLBACK;
