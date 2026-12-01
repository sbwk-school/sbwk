-- =========================================================================
-- สคริปต์แปลงรหัสประจำตัวนักเรียน (student_id) เป็น 5 หลัก (เติม 0 ด้านหน้า)
-- สำหรับรันใน Supabase SQL Editor
-- ครอบคลุมทั้ง 12 ตารางที่อ้างอิง student_id เพื่อไม่ให้ประวัติย้อนหลังขาด
-- ตัวอย่าง: '1234' -> '01234' | '987' -> '00987' | '01234' -> คงเดิม
-- =========================================================================

-- -------------------------------------------------------------------------
-- ขั้นที่ 1: ตรวจสอบจำนวนแถวที่จะถูกแปลง และตรวจหารหัสซ้ำก่อน (รันดูอย่างเดียวได้ ปลอดภัย 100%)
-- -------------------------------------------------------------------------
SELECT 'std (จำนวนที่จะเติม 0)' AS item, COUNT(*) AS rows_count FROM public.std WHERE TRIM(student_id) ~ '^[0-9]{1,4}$'
UNION ALL SELECT 'att', COUNT(*) FROM public.att WHERE TRIM(student_id) ~ '^[0-9]{1,4}$'
UNION ALL SELECT 'pk8', COUNT(*) FROM public.pk8 WHERE TRIM(student_id) ~ '^[0-9]{1,4}$'
UNION ALL SELECT 'pk9', COUNT(*) FROM public.pk9 WHERE TRIM(student_id) ~ '^[0-9]{1,4}$'
UNION ALL SELECT 'exm', COUNT(*) FROM public.exm WHERE TRIM(student_id) ~ '^[0-9]{1,4}$'
UNION ALL SELECT 'pk11', COUNT(*) FROM public.pk11 WHERE TRIM(student_id) ~ '^[0-9]{1,4}$'
UNION ALL SELECT 'mis', COUNT(*) FROM public.mis WHERE TRIM(student_id) ~ '^[0-9]{1,4}$'
UNION ALL SELECT 'hair', COUNT(*) FROM public.hair WHERE TRIM(student_id) ~ '^[0-9]{1,4}$'
UNION ALL SELECT 'stress_eval', COUNT(*) FROM public.stress_eval WHERE TRIM(student_id) ~ '^[0-9]{1,4}$'
UNION ALL SELECT 'sdq_eval', COUNT(*) FROM public.sdq_eval WHERE TRIM(student_id) ~ '^[0-9]{1,4}$'
UNION ALL SELECT 'suicide_eval', COUNT(*) FROM public.suicide_eval WHERE TRIM(student_id) ~ '^[0-9]{1,4}$'
UNION ALL SELECT 'app_data', COUNT(*) FROM public.app_data WHERE TRIM(student_id) ~ '^[0-9]{1,4}$';

-- ตรวจสอบรหัสชนกันในตารางที่มี PRIMARY KEY / UNIQUE ร่วมกับ student_id (กรณีมีทั้ง '1234' และ '01234' พร้อมกัน)
SELECT 'std' AS tbl, a.student_id AS id_old, b.student_id AS id_5digit
FROM public.std a
JOIN public.std b ON b.student_id = LPAD(TRIM(a.student_id), 5, '0')
WHERE TRIM(a.student_id) ~ '^[0-9]{1,4}$'
UNION ALL
SELECT 'att', a.student_id, b.student_id
FROM public.att a
JOIN public.att b ON b.date = a.date AND b.student_id = LPAD(TRIM(a.student_id), 5, '0')
WHERE TRIM(a.student_id) ~ '^[0-9]{1,4}$'
UNION ALL
SELECT 'pk8', a.student_id, b.student_id
FROM public.pk8 a
JOIN public.pk8 b ON b.notice_count = a.notice_count AND b.student_id = LPAD(TRIM(a.student_id), 5, '0')
WHERE TRIM(a.student_id) ~ '^[0-9]{1,4}$'
UNION ALL
SELECT 'pk9', a.student_id, b.student_id
FROM public.pk9 a
JOIN public.pk9 b ON b.notice_count = a.notice_count AND b.student_id = LPAD(TRIM(a.student_id), 5, '0')
WHERE TRIM(a.student_id) ~ '^[0-9]{1,4}$'
UNION ALL
SELECT 'exm', a.student_id, b.student_id
FROM public.exm a
JOIN public.exm b ON b.type = a.type AND b.student_id = LPAD(TRIM(a.student_id), 5, '0')
WHERE TRIM(a.student_id) ~ '^[0-9]{1,4}$'
UNION ALL
SELECT 'hair', a.student_id, b.student_id
FROM public.hair a
JOIN public.hair b ON b.check_date = a.check_date AND b.student_id = LPAD(TRIM(a.student_id), 5, '0')
WHERE TRIM(a.student_id) ~ '^[0-9]{1,4}$';


-- -------------------------------------------------------------------------
-- ขั้นที่ 2: สคริปต์อัปเดตจริงทั้ง 12 ตารางใน Transaction เดียว (Atomic)
-- (ถ้าพบรหัสชนกัน Transaction จะยกเลิกอัตโนมัติ ไม่มีข้อมูลเสียหายบางส่วน)
-- -------------------------------------------------------------------------
BEGIN;

DO $$
DECLARE
    dup_count INT := 0;
BEGIN
    -- เช็กการชนกันใน std ก่อนเริ่ม
    SELECT COUNT(*) INTO dup_count
    FROM public.std a
    JOIN public.std b ON b.student_id = LPAD(TRIM(a.student_id), 5, '0')
    WHERE TRIM(a.student_id) ~ '^[0-9]{1,4}$';

    IF dup_count > 0 THEN
        RAISE EXCEPTION 'พบรหัสนักเรียนซ้ำในตาราง std % รายการ (มีทั้งแบบมี 0 และไม่มี 0) กรุณารันส่วนตรวจสอบด้านบนและจัดการรายการซ้ำก่อน', dup_count;
    END IF;

    -- 1. std
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'std') THEN
        UPDATE public.std
        SET student_id = LPAD(TRIM(student_id), 5, '0')
        WHERE TRIM(student_id) ~ '^[0-9]{1,4}$';
    END IF;

    -- 2. att
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'att') THEN
        UPDATE public.att
        SET student_id = LPAD(TRIM(student_id), 5, '0')
        WHERE TRIM(student_id) ~ '^[0-9]{1,4}$';
    END IF;

    -- 3. pk8
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'pk8') THEN
        UPDATE public.pk8
        SET student_id = LPAD(TRIM(student_id), 5, '0')
        WHERE TRIM(student_id) ~ '^[0-9]{1,4}$';
    END IF;

    -- 4. pk9
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'pk9') THEN
        UPDATE public.pk9
        SET student_id = LPAD(TRIM(student_id), 5, '0')
        WHERE TRIM(student_id) ~ '^[0-9]{1,4}$';
    END IF;

    -- 5. exm
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'exm') THEN
        UPDATE public.exm
        SET student_id = LPAD(TRIM(student_id), 5, '0')
        WHERE TRIM(student_id) ~ '^[0-9]{1,4}$';
    END IF;

    -- 6. pk11
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'pk11') THEN
        UPDATE public.pk11
        SET student_id = LPAD(TRIM(student_id), 5, '0')
        WHERE TRIM(student_id) ~ '^[0-9]{1,4}$';
    END IF;

    -- 7. mis
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'mis') THEN
        UPDATE public.mis
        SET student_id = LPAD(TRIM(student_id), 5, '0')
        WHERE TRIM(student_id) ~ '^[0-9]{1,4}$';
    END IF;

    -- 8. hair
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'hair') THEN
        UPDATE public.hair
        SET student_id = LPAD(TRIM(student_id), 5, '0')
        WHERE TRIM(student_id) ~ '^[0-9]{1,4}$';
    END IF;

    -- 9. stress_eval
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'stress_eval') THEN
        UPDATE public.stress_eval
        SET student_id = LPAD(TRIM(student_id), 5, '0')
        WHERE TRIM(student_id) ~ '^[0-9]{1,4}$';
    END IF;

    -- 10. sdq_eval
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'sdq_eval') THEN
        UPDATE public.sdq_eval
        SET student_id = LPAD(TRIM(student_id), 5, '0')
        WHERE TRIM(student_id) ~ '^[0-9]{1,4}$';
    END IF;

    -- 11. suicide_eval
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'suicide_eval') THEN
        UPDATE public.suicide_eval
        SET student_id = LPAD(TRIM(student_id), 5, '0')
        WHERE TRIM(student_id) ~ '^[0-9]{1,4}$';
    END IF;

    -- 12. app_data
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'app_data') THEN
        UPDATE public.app_data
        SET student_id = LPAD(TRIM(student_id), 5, '0')
        WHERE TRIM(student_id) ~ '^[0-9]{1,4}$';
    END IF;
END $$;

COMMIT;
