-- 家庭物品与购入审批。家庭数据不进入公开的站点接口。
CREATE TABLE family_households (
    id BIGSERIAL PRIMARY KEY,
    name VARCHAR(80) NOT NULL,
    created_by BIGINT NOT NULL REFERENCES users(id),
    created_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE family_members (
    id BIGSERIAL PRIMARY KEY,
    household_id BIGINT NOT NULL REFERENCES family_households(id) ON DELETE CASCADE,
    user_id BIGINT UNIQUE REFERENCES users(id) ON DELETE SET NULL,
    display_name VARCHAR(80) NOT NULL,
    role VARCHAR(16) NOT NULL,
    status VARCHAR(16) NOT NULL DEFAULT 'active',
    created_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_family_members_household ON family_members(household_id, status);

CREATE TABLE family_categories (
    id BIGSERIAL PRIMARY KEY,
    household_id BIGINT NOT NULL REFERENCES family_households(id) ON DELETE CASCADE,
    parent_id BIGINT REFERENCES family_categories(id) ON DELETE CASCADE,
    name VARCHAR(80) NOT NULL,
    sort_order INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX idx_family_categories_household ON family_categories(household_id, parent_id, sort_order);

CREATE TABLE family_photos (
    id BIGSERIAL PRIMARY KEY,
    household_id BIGINT NOT NULL REFERENCES family_households(id) ON DELETE CASCADE,
    storage_key VARCHAR(100) NOT NULL UNIQUE,
    uploaded_by BIGINT NOT NULL REFERENCES users(id),
    created_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE family_purchase_requests (
    id BIGSERIAL PRIMARY KEY,
    household_id BIGINT NOT NULL REFERENCES family_households(id) ON DELETE CASCADE,
    requester_id BIGINT NOT NULL REFERENCES users(id),
    approver_id BIGINT REFERENCES users(id),
    status VARCHAR(20) NOT NULL DEFAULT 'pending',
    reason VARCHAR(500) NOT NULL DEFAULT '',
    decision_note VARCHAR(500) NOT NULL DEFAULT '',
    created_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    decided_at TIMESTAMP(6)
);
CREATE INDEX idx_family_requests_household ON family_purchase_requests(household_id, status, created_at);

CREATE TABLE family_purchase_lines (
    id BIGSERIAL PRIMARY KEY,
    request_id BIGINT NOT NULL REFERENCES family_purchase_requests(id) ON DELETE CASCADE,
    name VARCHAR(160) NOT NULL,
    category_id BIGINT NOT NULL REFERENCES family_categories(id),
    owner_member_id BIGINT REFERENCES family_members(id),
    quantity INTEGER NOT NULL,
    received_quantity INTEGER NOT NULL DEFAULT 0,
    estimated_cost DECIMAL(12,2),
    product_url VARCHAR(500)
);

CREATE TABLE family_items (
    id BIGSERIAL PRIMARY KEY,
    household_id BIGINT NOT NULL REFERENCES family_households(id) ON DELETE CASCADE,
    category_id BIGINT NOT NULL REFERENCES family_categories(id),
    owner_member_id BIGINT REFERENCES family_members(id),
    name VARCHAR(160) NOT NULL,
    location VARCHAR(120) NOT NULL DEFAULT '',
    quantity INTEGER NOT NULL,
    unit VARCHAR(20) NOT NULL DEFAULT '件',
    source VARCHAR(20) NOT NULL,
    purchase_line_id BIGINT REFERENCES family_purchase_lines(id),
    actual_cost DECIMAL(12,2),
    notes VARCHAR(1000) NOT NULL DEFAULT '',
    status VARCHAR(20) NOT NULL DEFAULT 'active',
    deleted_reason VARCHAR(20),
    deleted_at TIMESTAMP(6),
    created_by BIGINT NOT NULL REFERENCES users(id),
    created_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_family_items_filters ON family_items(household_id, status, category_id, owner_member_id);

CREATE TABLE family_item_photos (
    item_id BIGINT NOT NULL REFERENCES family_items(id) ON DELETE CASCADE,
    photo_id BIGINT NOT NULL REFERENCES family_photos(id),
    sort_order INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY(item_id, photo_id),
    UNIQUE(photo_id)
);

CREATE TABLE family_events (
    id BIGSERIAL PRIMARY KEY,
    household_id BIGINT NOT NULL REFERENCES family_households(id) ON DELETE CASCADE,
    actor_id BIGINT NOT NULL REFERENCES users(id),
    entity_type VARCHAR(20) NOT NULL,
    entity_id BIGINT NOT NULL,
    action VARCHAR(30) NOT NULL,
    detail VARCHAR(500) NOT NULL DEFAULT '',
    created_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_family_events_entity ON family_events(household_id, entity_type, entity_id, created_at);
