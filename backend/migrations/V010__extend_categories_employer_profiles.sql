-- D03 / BR48: keep all category IDs and historical profile data.
ALTER TABLE public.job_categories ADD COLUMN is_active BOOLEAN NOT NULL DEFAULT TRUE;

ALTER TABLE public.employer_profiles
    ADD COLUMN business_type VARCHAR(20),
    ADD COLUMN tax_code VARCHAR(50),
    ADD COLUMN industry_id BIGINT REFERENCES public.job_categories(category_id) ON DELETE RESTRICT,
    ADD COLUMN province_code VARCHAR(16) REFERENCES public.administrative_provinces(province_code) ON DELETE RESTRICT,
    ADD COLUMN ward_code VARCHAR(16),
    ADD COLUMN address_detail VARCHAR(255),
    ADD COLUMN logo_storage_key VARCHAR(255),
    ADD COLUMN website_url VARCHAR(500),
    ADD CONSTRAINT chk_employer_business_type CHECK (business_type IN ('COMPANY', 'INDIVIDUAL_SHOP')),
    ADD CONSTRAINT chk_employer_ward_parent CHECK (ward_code IS NULL OR province_code IS NOT NULL),
    ADD CONSTRAINT fk_employer_province_ward FOREIGN KEY (province_code, ward_code)
        REFERENCES public.administrative_wards(province_code, ward_code) ON DELETE RESTRICT;

CREATE INDEX idx_employer_industry ON public.employer_profiles(industry_id);
CREATE INDEX idx_employer_location ON public.employer_profiles(province_code, ward_code);
