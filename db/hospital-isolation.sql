-- Three-table migration; apply inside a backed-up transaction.
-- Existing explicitly fictional presentation roster; no real records are moved.
UPDATE public.patients SET hospital_domain_id='sample-careflow-20260914'
 WHERE hospital_domain_id IS NULL AND data_origin='SAMPLE' AND patient_code LIKE 'SAMPLE%';
UPDATE public.staff SET hospital_name='가상 CareFlow 요양병원'
 WHERE hospital_domain_id='sample-careflow-20260914';
ALTER TABLE public.patients ALTER COLUMN hospital_domain_id SET NOT NULL;
ALTER TABLE public.patients ADD CONSTRAINT patients_hospital_id_check CHECK(hospital_domain_id ~ '^[a-z0-9][a-z0-9_-]{0,49}$');
ALTER TABLE public.staff ADD CONSTRAINT staff_hospital_id_check CHECK(hospital_domain_id IS NULL OR hospital_domain_id ~ '^[a-z0-9][a-z0-9_-]{0,49}$');
ALTER TABLE public.patients DROP CONSTRAINT patients_staff_id_fkey;
ALTER TABLE public.patients ADD CONSTRAINT patients_staff_hospital_fk FOREIGN KEY(staff_id,hospital_domain_id) REFERENCES public.staff(id,hospital_domain_id) ON DELETE RESTRICT;
ALTER TABLE public.patients DROP CONSTRAINT patients_patient_code_key;
ALTER TABLE public.patients ADD CONSTRAINT patients_hospital_code_key UNIQUE(hospital_domain_id,patient_code);
ALTER TABLE public.patients DROP CONSTRAINT patients_data_origin_check;
ALTER TABLE public.patients ADD CONSTRAINT patients_data_origin_check CHECK(data_origin IN ('SAMPLE','MOCKUP','LIVE'));
ALTER TABLE public.staff DROP CONSTRAINT staff_data_origin_check;
ALTER TABLE public.staff ADD CONSTRAINT staff_data_origin_check CHECK(data_origin IN ('SAMPLE','MOCKUP','LIVE'));
-- FORCE covers table owner sessions; superuser/BYPASSRLS must not be used by the API.
ALTER TABLE public.patients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.patients FORCE ROW LEVEL SECURITY;
ALTER TABLE public.staff ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff FORCE ROW LEVEL SECURITY;
ALTER TABLE public.fall_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fall_events FORCE ROW LEVEL SECURITY;
CREATE POLICY hospital_scope ON public.patients FOR ALL USING(current_setting('careflow.admin',true)='true' OR hospital_domain_id=current_setting('careflow.hospital_id',true)) WITH CHECK(current_setting('careflow.admin',true)='true' OR hospital_domain_id=current_setting('careflow.hospital_id',true));
CREATE POLICY hospital_scope ON public.fall_events FOR ALL USING(current_setting('careflow.admin',true)='true' OR hospital_domain_id=current_setting('careflow.hospital_id',true)) WITH CHECK(current_setting('careflow.admin',true)='true' OR hospital_domain_id=current_setting('careflow.hospital_id',true));
CREATE POLICY hospital_read ON public.staff FOR SELECT USING(current_setting('careflow.admin',true)='true' OR hospital_domain_id=current_setting('careflow.hospital_id',true) OR auth_subject=NULLIF(current_setting('careflow.uid',true),''));
CREATE POLICY admin_staff_write ON public.staff FOR ALL USING(current_setting('careflow.admin',true)='true') WITH CHECK(current_setting('careflow.admin',true)='true');
