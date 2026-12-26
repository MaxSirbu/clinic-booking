-- The language of a person's emails. NULL until they choose one: then the clinic's language is used.
ALTER TABLE users ADD COLUMN language text CHECK (language IN ('en', 'ro'));

-- The clinic writes its texts once, and can add an English version. Empty means there is none.
ALTER TABLE services
  ADD COLUMN name_en        text NOT NULL DEFAULT '',
  ADD COLUMN description_en text NOT NULL DEFAULT '';
ALTER TABLE specialists
  ADD COLUMN title_en text NOT NULL DEFAULT '',
  ADD COLUMN bio_en   text NOT NULL DEFAULT '';
