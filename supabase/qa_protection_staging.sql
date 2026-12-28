-- ============================================================================
-- OUMate QA Sprint (2026-12-29) — Staging-Only Read-Only Audit & Server Guard
-- KHÔNG TỰ CHẠY TRÊN PRODUCTION KHI CHƯA CÓ XÁC NHẬN CỦA CHỦ DỰ ÁN!
-- Chạy thử trên Supabase Staging trước và đối chiếu bằng chứng trước khi áp dụng.
-- ============================================================================

-- ============================================================================
-- PHẦN 1: SCRIPT KIỂM TRA CHỈ ĐỌC (READ-ONLY AUDIT — AN TOÀN 100%)
-- Mục đích: Phát hiện dữ liệu lịch sử đã bị bản client cũ đánh dấu `deleted_at`
-- ngoài ý muốn (G01 / T01 / K35) để xem trước và khôi phục chọn lọc theo từng user.
-- ============================================================================

-- 1A. Thống kê các bản ghi bảng điểm bị xóa mềm hàng loạt cùng thời điểm trong khi user vẫn có kỳ khác hoạt động
SELECT
  gr.user_id,
  gr.semester_order,
  gr.semester_name,
  gr.deleted_at,
  COUNT(*) AS deleted_course_count,
  STRING_AGG(gr.course_code, ', ' ORDER BY gr.course_code) AS affected_courses
FROM public.grade_records gr
WHERE gr.deleted_at IS NOT NULL
GROUP BY gr.user_id, gr.semester_order, gr.semester_name, gr.deleted_at
HAVING COUNT(*) >= 2
ORDER BY gr.deleted_at DESC;

-- 1B. Thống kê các buổi TKB bị xóa mềm hàng loạt cùng thời điểm trong 1 học kỳ
SELECT
  cs.user_id,
  cs.semester_key,
  cs.deleted_at,
  COUNT(*) AS deleted_session_count,
  STRING_AGG(DISTINCT cs.course_code, ', ' ORDER BY cs.course_code) AS affected_courses
FROM public.class_sessions cs
WHERE cs.deleted_at IS NOT NULL
GROUP BY cs.user_id, cs.semester_key, cs.deleted_at
HAVING COUNT(*) >= 2
ORDER BY cs.deleted_at DESC;

-- 1C. Kiểm tra xem có bản ghi điểm nào bị ghi đè từ có điểm về trống không (in_progress = true nhưng có điểm quá trình/thi bất thường)
SELECT
  user_id,
  semester_order,
  course_code,
  course_name,
  process_score,
  exam_score,
  score_10,
  score_4,
  in_progress,
  updated_at
FROM public.grade_records
WHERE deleted_at IS NULL
  AND in_progress = true
  AND (score_10 IS NOT NULL OR score_4 IS NOT NULL)
ORDER BY updated_at DESC;

-- ============================================================================
-- PHẦN 2: CƠ CHẾ BẢO VỆ PHÍA MÁY CHỦ CHO STAGING (ĐỀ XUẤT DUYỆT TRƯỚC KHI CHẠY)
-- Mục đích (Mục 2 #7): Ngăn client PWA phiên bản cũ (chưa reload Service Worker)
-- âm thầm đẩy cờ xóa `deleted_at` làm mất điểm cũ hoặc xóa trắng điểm đã chốt.
-- KHÔNG làm suy yếu Row-Level Security (RLS) hiện có.
-- ============================================================================

/*
CREATE OR REPLACE FUNCTION public.guard_grade_records_preservation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  -- 1. Chặn client cũ xóa mềm bản ghi điểm đã tồn tại (G01 / K35).
  --    Chỉ cho phép xóa thật sự nếu có session config `oumate.allow_grade_delete = 'true'`
  --    (hoặc từ quản trị viên service_role).
  IF OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL THEN
    IF current_setting('role', true) = 'authenticated'
       AND coalesce(current_setting('oumate.allow_grade_delete', true), '') <> 'true' THEN
      -- Giữ nguyên bản ghi thay vì đánh dấu xóa ngoài ý muốn
      NEW.deleted_at := NULL;
    END IF;
  END IF;

  -- 2. Chặn client cũ ghi đè trống lên môn đã chốt điểm chính thức (G02).
  IF OLD.deleted_at IS NULL
     AND OLD.in_progress = false
     AND (OLD.score_4 IS NOT NULL OR OLD.score_10 IS NOT NULL OR OLD.is_exempt = true)
     AND NEW.in_progress = true
     AND NEW.score_4 IS NULL
     AND NEW.score_10 IS NULL
     AND NEW.is_exempt = false THEN
    NEW.score_10 := OLD.score_10;
    NEW.score_4 := OLD.score_4;
    NEW.letter_grade := OLD.letter_grade;
    NEW.is_exempt := OLD.is_exempt;
    NEW.in_progress := OLD.in_progress;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_grade_records_preservation ON public.grade_records;
CREATE TRIGGER trg_guard_grade_records_preservation
  BEFORE UPDATE ON public.grade_records
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_grade_records_preservation();
*/
