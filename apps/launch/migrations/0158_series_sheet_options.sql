ALTER TABLE series_settings ADD COLUMN sheet_title TEXT NOT NULL DEFAULT 'date';
ALTER TABLE series_settings ADD COLUMN sheet_order TEXT NOT NULL DEFAULT 'desc';
