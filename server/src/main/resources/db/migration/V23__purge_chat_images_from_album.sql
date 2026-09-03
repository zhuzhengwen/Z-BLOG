-- 修 bug：私信里发的图片被误加进了相册，冒到博客/门户的相册墙上。
--
-- 成因：App 聊天页上传图走 uploadImageMe，而它默认 addToAlbum=true，于是每张
-- 聊天图都在 photos 表建了一条记录。前端已改成 addToAlbum=false（不再新增），
-- 这里把存量的误入库记录清掉。
--
-- 只删「确实是某人聊天图」的记录：photos.url 命中该用户发出的 [img] 私信，
-- 且照片属主就是发图的人。聊天图的 url 是每次上传新生成的 UUID，不会和正常
-- 相册图/文章配图撞，owner 再兜一层，误删风险极低。只删库记录，不动磁盘文件
-- （聊天记录还在引用这些图，删文件会让历史消息裂图）。
DELETE FROM photos p
WHERE EXISTS (
    SELECT 1 FROM messages m
    WHERE m.body LIKE '[img]%'
      AND SUBSTRING(m.body FROM 6) = p.url
      AND m.sender_id = p.owner_id
);
