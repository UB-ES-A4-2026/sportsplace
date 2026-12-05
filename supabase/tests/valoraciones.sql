-- US-44 CA14-CA15: ejecutar solo en la base aislada, tras las migraciones.
BEGIN;
DO $tests$
DECLARE
    usuario_comprador UUID := gen_random_uuid();
    usuario_vendedor UUID := gen_random_uuid();
    comprador UUID;
    vendedor UUID;
    anuncio UUID;
    pedido UUID;
    segundo_pedido UUID;
    nueva public.valoraciones%ROWTYPE;
    puntuacion_invalida INTEGER;
    comentario_invalido TEXT;
BEGIN
    INSERT INTO auth.users (id) VALUES (usuario_comprador), (usuario_vendedor);
    INSERT INTO public.centros (usuario_id, nombre, email, localidad,
        politica_privacidad_aceptada, politica_privacidad_aceptada_en)
    VALUES (usuario_comprador, 'Comprador valoraciones', 't44-comprador@example.invalid', 'Barcelona', TRUE, now())
    RETURNING id INTO comprador;
    INSERT INTO public.centros (usuario_id, nombre, email, localidad,
        politica_privacidad_aceptada, politica_privacidad_aceptada_en)
    VALUES (usuario_vendedor, 'Vendedor valoraciones', 't44-vendedor@example.invalid', 'Barcelona', TRUE, now())
    RETURNING id INTO vendedor;
    INSERT INTO public.anuncios (centro_id, titulo, descripcion, categoria, deporte,
        unidades_disponibles, estado_material, modalidad, publicado_en)
    VALUES (vendedor, 'Balones para probar valoraciones', 'Material deportivo de pruebas en buen estado.',
        'balones', 'baloncesto', 10, 'buen_estado', 'donacion', now())
    RETURNING id INTO anuncio;
    INSERT INTO public.pedidos (anuncio_id, comprador_centro_id, vendedor_centro_id,
        titulo_anuncio, unidades, modalidad, total_centimos, metodo_entrega, estado, recibido_en)
    VALUES (anuncio, comprador, vendedor, 'Balones para probar valoraciones', 1,
        'donacion', 0, 'recogida', 'recibido', now()) RETURNING id INTO pedido;
    INSERT INTO public.pedidos (anuncio_id, comprador_centro_id, vendedor_centro_id,
        titulo_anuncio, unidades, modalidad, total_centimos, metodo_entrega, estado, recibido_en)
    VALUES (anuncio, comprador, vendedor, 'Balones para probar valoraciones', 1,
        'donacion', 0, 'recogida', 'recibido', now()) RETURNING id INTO segundo_pedido;

    -- Ambas partes pueden guardar una, con comentario de 500 caracteres o nulo.
    INSERT INTO public.valoraciones (pedido_id, centro_autor_id, centro_valorado_id,
        autor_usuario_id, rol_autor, puntuacion, comentario)
    VALUES (pedido, comprador, vendedor, usuario_comprador, 'comprador', 4, repeat('🏀', 500))
    RETURNING * INTO nueva;
    IF nueva.id IS NULL OR nueva.creada_en IS NULL OR char_length(nueva.comentario) <> 500 THEN
        RAISE EXCEPTION 'CA14: valores por defecto o comentario Unicode incorrectos';
    END IF;
    INSERT INTO public.valoraciones (pedido_id, centro_autor_id, centro_valorado_id,
        autor_usuario_id, rol_autor, puntuacion)
    VALUES (pedido, vendedor, comprador, usuario_vendedor, 'vendedor', 5);

    BEGIN
        INSERT INTO public.valoraciones (pedido_id, centro_autor_id, centro_valorado_id,
            autor_usuario_id, rol_autor, puntuacion)
        VALUES (pedido, comprador, vendedor, usuario_comprador, 'comprador', 3);
        RAISE EXCEPTION 'CA14: se permitio valorar dos veces el mismo pedido';
    EXCEPTION WHEN unique_violation THEN NULL;
    END;

    FOREACH puntuacion_invalida IN ARRAY ARRAY[0, 6] LOOP
        BEGIN
            INSERT INTO public.valoraciones (pedido_id, centro_autor_id, centro_valorado_id,
                autor_usuario_id, rol_autor, puntuacion)
            VALUES (segundo_pedido, comprador, vendedor, usuario_comprador, 'comprador', puntuacion_invalida);
            RAISE EXCEPTION 'CA14: se acepto puntuacion fuera de 1-5';
        EXCEPTION WHEN check_violation THEN NULL;
        END;
    END LOOP;
    FOREACH comentario_invalido IN ARRAY ARRAY['', repeat('x', 501)] LOOP
        BEGIN
            INSERT INTO public.valoraciones (pedido_id, centro_autor_id, centro_valorado_id,
                autor_usuario_id, rol_autor, puntuacion, comentario)
            VALUES (segundo_pedido, comprador, vendedor, usuario_comprador, 'comprador', 4, comentario_invalido);
            RAISE EXCEPTION 'CA14: se acepto comentario fuera de 1-500';
        EXCEPTION WHEN check_violation THEN NULL;
        END;
    END LOOP;
    BEGIN
        INSERT INTO public.valoraciones (pedido_id, centro_autor_id, centro_valorado_id,
            autor_usuario_id, rol_autor, puntuacion)
        VALUES (segundo_pedido, comprador, comprador, usuario_comprador, 'comprador', 4);
        RAISE EXCEPTION 'CA14: se acepto una valoracion al propio centro';
    EXCEPTION WHEN check_violation THEN NULL;
    END;
    BEGIN
        INSERT INTO public.valoraciones (pedido_id, centro_autor_id, centro_valorado_id,
            autor_usuario_id, rol_autor, puntuacion)
        VALUES (segundo_pedido, comprador, vendedor, usuario_comprador, 'tercero', 4);
        RAISE EXCEPTION 'CA14: se acepto un papel que no existe';
    EXCEPTION WHEN check_violation THEN NULL;
    END;
    BEGIN
        INSERT INTO public.valoraciones (pedido_id, centro_autor_id, centro_valorado_id,
            autor_usuario_id, rol_autor, puntuacion)
        VALUES (segundo_pedido, comprador, vendedor, gen_random_uuid(), 'comprador', 4);
        RAISE EXCEPTION 'CA14: se acepto un usuario de auditoria inexistente';
    EXCEPTION WHEN foreign_key_violation THEN NULL;
    END;

    IF NOT EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = 'public'
        AND tablename = 'valoraciones' AND indexname = 'valoraciones_centro_fecha'
        AND indexdef LIKE '%(centro_valorado_id, creada_en DESC)%') THEN
        RAISE EXCEPTION 'CA15: falta el indice por centro valorado y fecha';
    END IF;
    IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.valoraciones'::regclass) THEN
        RAISE EXCEPTION 'CA15: RLS no esta activada';
    END IF;
END;
$tests$;

SET LOCAL ROLE anon;
DO $tests$
BEGIN
    BEGIN
        PERFORM id FROM public.valoraciones LIMIT 1;
        RAISE EXCEPTION 'CA15: anon puede consultar valoraciones directamente';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
END;
$tests$;
RESET ROLE;
SET LOCAL ROLE authenticated;
DO $tests$
BEGIN
    BEGIN
        PERFORM id FROM public.valoraciones LIMIT 1;
        RAISE EXCEPTION 'CA15: authenticated puede consultar valoraciones directamente';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
END;
$tests$;
RESET ROLE;
ROLLBACK;
