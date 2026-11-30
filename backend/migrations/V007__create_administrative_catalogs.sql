-- D07C / BR43: catalog only. Profile/job foreign keys belong to D03/D05.
CREATE TABLE public.administrative_provinces (
    province_code VARCHAR(16) PRIMARY KEY,
    name VARCHAR(200) NOT NULL,
    source_version VARCHAR(100) NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    CONSTRAINT chk_provinces_code CHECK (province_code = btrim(province_code) AND length(province_code) BETWEEN 1 AND 16),
    CONSTRAINT chk_provinces_name CHECK (name = btrim(name) AND name <> ''),
    CONSTRAINT chk_provinces_source CHECK (source_version = btrim(source_version) AND source_version <> '')
);

CREATE TABLE public.administrative_wards (
    ward_code VARCHAR(16) PRIMARY KEY,
    province_code VARCHAR(16) NOT NULL REFERENCES public.administrative_provinces(province_code) ON DELETE RESTRICT ON UPDATE RESTRICT,
    name VARCHAR(200) NOT NULL,
    source_version VARCHAR(100) NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    CONSTRAINT uq_wards_province_ward UNIQUE (province_code, ward_code),
    CONSTRAINT chk_wards_code CHECK (ward_code = btrim(ward_code) AND length(ward_code) BETWEEN 1 AND 16),
    CONSTRAINT chk_wards_name CHECK (name = btrim(name) AND name <> ''),
    CONSTRAINT chk_wards_source CHECK (source_version = btrim(source_version) AND source_version <> '')
);
-- UNIQUE above supplies the province/ward index; do not create a duplicate.
