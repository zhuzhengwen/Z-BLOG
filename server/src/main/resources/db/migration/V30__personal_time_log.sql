CREATE TABLE time_projects (
    id BIGSERIAL PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name VARCHAR(30) NOT NULL,
    UNIQUE (user_id, name),
    UNIQUE (user_id, id)
);

CREATE TABLE time_entries (
    id BIGSERIAL PRIMARY KEY,
    user_id BIGINT NOT NULL,
    project_id BIGINT NOT NULL,
    started_at BIGINT NOT NULL,
    ended_at BIGINT,
    tag VARCHAR(30) NOT NULL DEFAULT '',
    FOREIGN KEY (user_id, project_id) REFERENCES time_projects(user_id, id) ON DELETE CASCADE,
    CHECK (ended_at IS NULL OR ended_at > started_at)
);

CREATE INDEX ix_time_entries_user_start ON time_entries(user_id, started_at);
