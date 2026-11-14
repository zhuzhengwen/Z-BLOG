-- Preserve existing column IDs and restore any default columns deleted in older versions.
INSERT INTO menus (title, kind, target, sort_order)
SELECT defaults.title, 'label', defaults.target, defaults.sort_order
FROM (VALUES
    ('文章', 'article', 10),
    ('思考', 'think', 30),
    ('笔记', 'note', 40),
    ('链接', 'link', 50)
) AS defaults(title, target, sort_order)
WHERE NOT EXISTS (
    SELECT 1 FROM menus WHERE kind = 'label' AND target = defaults.target
);

UPDATE menus SET visible = TRUE
WHERE kind = 'label' AND target IN ('article', 'think', 'note', 'link');
