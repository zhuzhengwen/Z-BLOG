-- 穿搭：季节、场合、上次穿着。
--
-- 原来一套穿搭只有名称和备注，存到十几套之后就只剩一串名字，没有任何能检索的维度。
-- 这三项是实际会拿来筛的：天冷了找冬天的、要去见客户找正式的、挑一套最近没穿的。
-- season / occasion 存自由文本而不是枚举，因为每个家庭的说法都不一样（「通勤」「遛娃」）。
ALTER TABLE wardrobe_outfits ADD COLUMN season VARCHAR(16) NOT NULL DEFAULT '';
ALTER TABLE wardrobe_outfits ADD COLUMN occasion VARCHAR(24) NOT NULL DEFAULT '';
ALTER TABLE wardrobe_outfits ADD COLUMN last_worn_on DATE;

-- 时间项目：排序与归档。
--
-- 原来项目只能改名。用过几周之后一定会有不再用的项目（换了工作、娃上学了），
-- 删掉会连带删掉历史记录（time_entries 的外键是 CASCADE），所以归档才是对的做法：
-- archived 的项目不再出现在计时按钮里，但历史统计照旧算得出来。
-- sort_order 让最常用的项目排在前面 —— 计时按钮一排四五个，顺序就是点击成本。
ALTER TABLE time_projects ADD COLUMN sort_order INT NOT NULL DEFAULT 0;
ALTER TABLE time_projects ADD COLUMN archived BOOLEAN NOT NULL DEFAULT FALSE;

-- 既有项目按 id 排好，避免全是 0 时顺序随查询计划漂移
UPDATE time_projects SET sort_order = id;
