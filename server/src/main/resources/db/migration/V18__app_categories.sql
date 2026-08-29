-- 应用分类：门户首页那排应用图标可以按类型分组展示。
--
-- 之前所有应用平铺在一个网格里；想区分「内容」「工具」只能靠 sort_order
-- 硬排。仿照 menus/labels 把分类做成站点可管理的一张表，站长在后台
-- 「站点 → 应用分类」里增删排序，每个应用各自挑一个归属。
--
-- category_id 可空：没归类的应用照常展示，门户上垫在所有分类组的后面，
-- 老数据升级后外观不变。删分类不删应用 —— 外键 SET NULL 把应用放回未分类。
CREATE TABLE app_categories (
    id          BIGSERIAL PRIMARY KEY,
    -- 分组标题，门户上每组应用上方显示
    title       VARCHAR(64) NOT NULL,
    sort_order  INTEGER     NOT NULL DEFAULT 0
);

CREATE INDEX idx_app_categories_order ON app_categories (sort_order, id);

ALTER TABLE apps ADD COLUMN category_id BIGINT REFERENCES app_categories (id) ON DELETE SET NULL;
