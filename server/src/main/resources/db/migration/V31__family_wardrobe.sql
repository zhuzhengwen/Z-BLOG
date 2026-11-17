ALTER TABLE family_photos ADD COLUMN purpose VARCHAR(16) NOT NULL DEFAULT 'inventory';

CREATE TABLE wardrobe_garments (
    id BIGSERIAL PRIMARY KEY,
    household_id BIGINT NOT NULL REFERENCES family_households(id) ON DELETE CASCADE,
    owner_member_id BIGINT REFERENCES family_members(id) ON DELETE SET NULL,
    name VARCHAR(80) NOT NULL,
    category VARCHAR(24) NOT NULL,
    notes VARCHAR(400) NOT NULL DEFAULT '',
    photo_id BIGINT UNIQUE REFERENCES family_photos(id) ON DELETE SET NULL,
    UNIQUE (household_id, id)
);

CREATE TABLE wardrobe_outfits (
    id BIGSERIAL PRIMARY KEY,
    household_id BIGINT NOT NULL REFERENCES family_households(id) ON DELETE CASCADE,
    name VARCHAR(80) NOT NULL,
    notes VARCHAR(400) NOT NULL DEFAULT '',
    UNIQUE (household_id, id)
);

CREATE TABLE wardrobe_outfit_garments (
    household_id BIGINT NOT NULL,
    outfit_id BIGINT NOT NULL,
    garment_id BIGINT NOT NULL,
    sort_order INT NOT NULL,
    PRIMARY KEY (outfit_id, garment_id),
    FOREIGN KEY (household_id, outfit_id) REFERENCES wardrobe_outfits(household_id, id) ON DELETE CASCADE,
    FOREIGN KEY (household_id, garment_id) REFERENCES wardrobe_garments(household_id, id) ON DELETE CASCADE
);
CREATE INDEX idx_wardrobe_outfit_garment ON wardrobe_outfit_garments(household_id, garment_id);
