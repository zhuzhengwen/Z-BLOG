package com.zblog.family;

import com.zblog.account.AccountService;
import com.zblog.domain.User;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.jdbc.support.KeyHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.math.BigDecimal;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.ResultSetMetaData;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/** 家庭数据的唯一入口。所有查询先从当前用户解析家庭，不能信客户端传来的 householdId。 */
@Service
public class FamilyService {
    private static final List<String> DELETE_REASONS = Arrays.asList("damaged", "discarded", "lost", "mistake");
    private static final String[][] DEFAULT_CATEGORIES = {
            {"服饰鞋包", "上衣", "裤裙", "外套", "内衣袜", "鞋", "包与配饰"},
            {"数码电子", "手机平板", "电脑", "影音摄影", "智能设备", "配件"},
            {"家用电器", "厨房电器", "清洁电器", "洗护电器", "环境电器", "照明"},
            {"家具家居", "家具", "床品", "收纳", "装饰"},
            {"厨房用品", "锅具", "餐具", "烹饪工具"},
            {"图书文具", "图书", "文具", "学习用品"},
            {"玩具育儿", "玩具", "童车", "婴幼儿用品"},
            {"运动出行", "运动器材", "户外用品", "出行用品"},
            {"日用健康", "个护", "清洁消耗品", "健康用品"},
            {"工具与收藏", "维修工具", "收藏品", "贵重物品"},
            {"其他"}
    };

    private final JdbcTemplate db;
    private final AccountService accounts;

    public FamilyService(JdbcTemplate db, AccountService accounts) {
        this.db = db;
        this.accounts = accounts;
    }

    public static class ItemInput {
        public String name;
        public Long categoryId;
        public Long ownerMemberId;
        public String location;
        public Integer quantity;
        public String unit;
        public String source;
        public Long purchaseLineId;
        public BigDecimal actualCost;
        public String notes;
        public List<Long> photoIds;
    }

    public static class PurchaseInput {
        public String reason;
        public List<PurchaseLineInput> lines;
    }

    public static class PurchaseLineInput {
        public String name;
        public Long categoryId;
        public Long ownerMemberId;
        public Integer quantity;
        public BigDecimal estimatedCost;
        public String productUrl;
    }

    private User user() { return accounts.requireUser(); }

    private static ResponseStatusException error(HttpStatus status, String message) {
        return new ResponseStatusException(status, message);
    }

    static String required(String value, int max, String label) {
        String s = value == null ? "" : value.trim();
        if (s.isEmpty() || s.length() > max) throw error(HttpStatus.BAD_REQUEST, label + "不能为空且不能超过 " + max + " 字");
        return s;
    }

    static String optional(String value, int max, String label) {
        String s = value == null ? "" : value.trim();
        if (s.length() > max) throw error(HttpStatus.BAD_REQUEST, label + "不能超过 " + max + " 字");
        return s;
    }

    private static int quantity(Integer value) {
        if (value == null || value < 1 || value > 100000) throw error(HttpStatus.BAD_REQUEST, "数量应在 1 到 100000 之间");
        return value;
    }

    private static BigDecimal cost(BigDecimal value) {
        if (value != null && (value.signum() < 0 || value.scale() > 2 || value.compareTo(new BigDecimal("9999999999.99")) > 0))
            throw error(HttpStatus.BAD_REQUEST, "金额无效");
        return value;
    }

    private static Map<String, Object> row(ResultSet rs) throws SQLException {
        Map<String, Object> result = new LinkedHashMap<>();
        ResultSetMetaData meta = rs.getMetaData();
        for (int i = 1; i <= meta.getColumnCount(); i++) {
            Object value = rs.getObject(i);
            if (value instanceof Timestamp) value = ((Timestamp) value).toInstant().toString();
            result.put(meta.getColumnLabel(i), value);
        }
        return result;
    }

    private List<Map<String, Object>> rows(String sql, Object... args) {
        return db.query(sql, (rs, n) -> row(rs), args);
    }

    private Map<String, Object> first(String sql, Object... args) {
        List<Map<String, Object>> found = rows(sql, args);
        return found.isEmpty() ? null : found.get(0);
    }

    long insert(String sql, Object... args) {
        KeyHolder key = new GeneratedKeyHolder();
        db.update(connection -> {
            PreparedStatement ps = connection.prepareStatement(sql, new String[]{"id"});
            for (int i = 0; i < args.length; i++) ps.setObject(i + 1, args[i]);
            return ps;
        }, key);
        if (key.getKey() == null) throw new IllegalStateException("数据库未返回新记录 ID");
        return key.getKey().longValue();
    }

    private long id(Map<String, Object> row) { return ((Number) row.get("id")).longValue(); }

    /** 当前用户的成员身份，包括邀请；不返回其他家庭的数据。 */
    public Map<String, Object> myMembership() {
        return first("SELECT m.id, m.household_id AS \"householdId\", m.role, m.status, " +
                        "m.display_name AS \"displayName\", h.name AS \"householdName\" " +
                        "FROM family_members m JOIN family_households h ON h.id=m.household_id WHERE m.user_id=?",
                user().getId());
    }

    public Map<String, Object> requireMember() {
        Map<String, Object> member = myMembership();
        if (member == null || !"active".equals(member.get("status")))
            throw error(HttpStatus.FORBIDDEN, "请先加入家庭");
        return member;
    }

    Map<String, Object> requireAdult() {
        Map<String, Object> member = requireMember();
        if (!"adult".equals(member.get("role"))) throw error(HttpStatus.FORBIDDEN, "只有家庭成年人可以操作");
        return member;
    }

    private long household(Map<String, Object> member) { return ((Number) member.get("householdId")).longValue(); }

    public Map<String, Object> overview() {
        Map<String, Object> membership = myMembership();
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("membership", membership);
        if (membership != null && "active".equals(membership.get("status"))) {
            result.put("members", members());
            result.put("categories", categories());
            result.put("reports", reports());
            // 互审要两个成年人：一个人的家庭发不出申请（见 createPurchase），
            // 前端据此把「申请购入 / 审批」收起来，而不是等用户填完表单再弹错。
            result.put("adultCount", db.queryForObject(
                    "SELECT COUNT(*) FROM family_members WHERE household_id=? AND role='adult' AND status='active'",
                    Long.class, household(membership)));
        }
        return result;
    }

    @Transactional
    public Map<String, Object> createHousehold(String name) {
        if (myMembership() != null) throw error(HttpStatus.CONFLICT, "你已属于一个家庭");
        User me = user();
        long hid = insert("INSERT INTO family_households(name,created_by) VALUES (?,?)", required(name, 80, "家庭名称"), me.getId());
        insert("INSERT INTO family_members(household_id,user_id,display_name,role,status) VALUES (?,?,?,'adult','active')",
                hid, me.getId(), required(me.getName() == null ? me.getLogin() : me.getName(), 80, "成员名称"));
        for (int i = 0; i < DEFAULT_CATEGORIES.length; i++) {
            String[] group = DEFAULT_CATEGORIES[i];
            long parent = insert("INSERT INTO family_categories(household_id,parent_id,name,sort_order) VALUES (?,NULL,?,?)", hid, group[0], i);
            for (int j = 1; j < group.length; j++)
                insert("INSERT INTO family_categories(household_id,parent_id,name,sort_order) VALUES (?,?,?,?)", hid, parent, group[j], j);
        }
        log(hid, me.getId(), "household", hid, "created", "创建家庭");
        return overview();
    }

    public List<Map<String, Object>> members() {
        long hid = household(requireMember());
        return rows("SELECT id, user_id AS \"userId\", display_name AS \"displayName\", role, status " +
                "FROM family_members WHERE household_id=? ORDER BY id", hid);
    }

    @Transactional
    public Map<String, Object> invite(String login) {
        Map<String, Object> member = requireAdult();
        String normalized = required(login, 64, "登录名").toLowerCase(Locale.ROOT);
        Map<String, Object> target = first("SELECT id, name, login FROM users WHERE login=? AND status='active' AND password_hash IS NOT NULL", normalized);
        if (target == null) throw error(HttpStatus.NOT_FOUND, "找不到可登录的用户");
        if (first("SELECT id FROM family_members WHERE user_id=?", id(target)) != null)
            throw error(HttpStatus.CONFLICT, "该用户已有家庭或邀请");
        long hid = household(member);
        long mid = insert("INSERT INTO family_members(household_id,user_id,display_name,role,status) VALUES (?,?,?,'adult','invited')",
                hid, id(target), target.get("name") == null ? target.get("login") : target.get("name"));
        log(hid, user().getId(), "member", mid, "invited", normalized);
        return first("SELECT id, display_name AS \"displayName\", role, status FROM family_members WHERE id=?", mid);
    }

    @Transactional
    public Map<String, Object> acceptInvitation() {
        Map<String, Object> membership = myMembership();
        if (membership == null || !"invited".equals(membership.get("status")))
            throw error(HttpStatus.CONFLICT, "没有待接受的家庭邀请");
        db.update("UPDATE family_members SET status='active' WHERE id=? AND status='invited'", id(membership));
        log(household(membership), user().getId(), "member", id(membership), "accepted", "接受邀请");
        return overview();
    }

    @Transactional
    public Map<String, Object> addChild(String name) {
        Map<String, Object> member = requireAdult();
        long hid = household(member);
        long mid = insert("INSERT INTO family_members(household_id,display_name,role,status) VALUES (? ,?,'child','active')",
                hid, required(name, 80, "孩子名称"));
        log(hid, user().getId(), "member", mid, "created", "新增孩子档案");
        return first("SELECT id, display_name AS \"displayName\", role, status FROM family_members WHERE id=?", mid);
    }

    public List<Map<String, Object>> categories() {
        long hid = household(requireMember());
        return rows("SELECT id, parent_id AS \"parentId\", name, sort_order AS \"sortOrder\" " +
                "FROM family_categories WHERE household_id=? ORDER BY sort_order,id", hid);
    }

    private void category(long hid, Long id) {
        if (id == null || first("SELECT id FROM family_categories WHERE id=? AND household_id=?", id, hid) == null)
            throw error(HttpStatus.BAD_REQUEST, "请选择本家庭的类别");
    }

    private void owner(long hid, Long id) {
        if (id != null && first("SELECT id FROM family_members WHERE id=? AND household_id=? AND status='active'", id, hid) == null)
            throw error(HttpStatus.BAD_REQUEST, "归属人不属于本家庭");
    }

    private void photos(long hid, List<Long> photoIds) { photos(hid, photoIds, null); }

    /**
     * 校验这批照片能挂到物品上。
     *
     * ownItemId 是「允许被占用的那件物品」：编辑时照片本来就挂在它名下，
     * 不排除掉的话，一次什么都没改的保存都会被「照片已用于其他物品」拦下。
     * 新建时传 null，等于谁都不许占。
     */
    private void photos(long hid, List<Long> photoIds, Long ownItemId) {
        if (photoIds == null || photoIds.isEmpty() || photoIds.size() > 8)
            throw error(HttpStatus.BAD_REQUEST, "每件物品必须有 1 到 8 张实物照片");
        if (new HashSet<>(photoIds).size() != photoIds.size())
            throw error(HttpStatus.BAD_REQUEST, "照片不能重复选择");
        for (Long photoId : photoIds) {
            if (photoId == null || first("SELECT id FROM family_photos WHERE id=? AND household_id=? AND purpose='inventory'", photoId, hid) == null)
                throw error(HttpStatus.BAD_REQUEST, "照片不属于本家庭");
            Map<String, Object> used = first("SELECT item_id AS id FROM family_item_photos WHERE photo_id=?", photoId);
            if (used != null && !sameId(ownItemId, used.get("id")))
                throw error(HttpStatus.BAD_REQUEST, "照片已用于其他物品");
        }
    }

    public Map<String, Object> photo(long photoId) {
        long hid = household(requireMember());
        Map<String, Object> photo = first("SELECT id, storage_key AS \"storageKey\" FROM family_photos WHERE id=? AND household_id=?", photoId, hid);
        if (photo == null) throw error(HttpStatus.NOT_FOUND, "照片不存在");
        return photo;
    }

    @Transactional
    public long savePhoto(String storageKey) {
        Map<String, Object> member = requireAdult();
        return insert("INSERT INTO family_photos(household_id,storage_key,uploaded_by) VALUES (?,?,?)",
                household(member), storageKey, user().getId());
    }

    private String itemSelect() {
        return "SELECT i.id, i.name, i.category_id AS \"categoryId\", c.name AS \"categoryName\", " +
                "c.parent_id AS \"parentCategoryId\", i.owner_member_id AS \"ownerMemberId\", " +
                "m.display_name AS \"ownerName\", i.location, i.quantity, i.unit, i.source, " +
                "i.purchase_line_id AS \"purchaseLineId\", i.actual_cost AS \"actualCost\", i.notes, i.status, " +
                "i.deleted_reason AS \"deletedReason\", i.created_at AS \"createdAt\", i.updated_at AS \"updatedAt\", " +
                "(SELECT ip.photo_id FROM family_item_photos ip WHERE ip.item_id=i.id ORDER BY ip.sort_order LIMIT 1) AS \"photoId\" " +
                "FROM family_items i JOIN family_categories c ON c.id=i.category_id " +
                "LEFT JOIN family_members m ON m.id=i.owner_member_id ";
    }

    public Map<String, Object> items(Long categoryId, Long ownerMemberId, String q, boolean deleted, int page, int perPage) {
        long hid = household(requireMember());
        int p = Math.max(1, page), pp = Math.min(100, Math.max(1, perPage));
        StringBuilder where = new StringBuilder(" WHERE i.household_id=? AND i.status=?");
        List<Object> args = new ArrayList<>();
        args.add(hid); args.add(deleted ? "deleted" : "active");
        if (categoryId != null) { where.append(" AND (i.category_id=? OR c.parent_id=?)"); args.add(categoryId); args.add(categoryId); }
        if (ownerMemberId != null) { where.append(" AND i.owner_member_id=?"); args.add(ownerMemberId); }
        if (q != null && !q.trim().isEmpty()) { where.append(" AND LOWER(i.name) LIKE ?"); args.add("%" + q.trim().toLowerCase(Locale.ROOT) + "%"); }
        String from = " FROM family_items i JOIN family_categories c ON c.id=i.category_id LEFT JOIN family_members m ON m.id=i.owner_member_id ";
        long total = db.queryForObject("SELECT COUNT(*)" + from + where, args.toArray(), Long.class);
        List<Object> paged = new ArrayList<>(args); paged.add(pp); paged.add((p - 1) * pp);
        List<Map<String, Object>> list = rows(itemSelect() + where + " ORDER BY i.created_at DESC,i.id DESC LIMIT ? OFFSET ?", paged.toArray());
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("items", list); result.put("total", total); result.put("page", p); result.put("perPage", pp);
        return result;
    }

    public Map<String, Object> item(long itemId) {
        long hid = household(requireMember());
        Map<String, Object> found = first(itemSelect() + " WHERE i.id=? AND i.household_id=?", itemId, hid);
        if (found == null) throw error(HttpStatus.NOT_FOUND, "物品不存在");
        found.put("photoIds", db.query("SELECT photo_id FROM family_item_photos WHERE item_id=? ORDER BY sort_order",
                (rs, n) -> rs.getLong(1), itemId));
        found.put("events", rows("SELECT action, detail, created_at AS \"createdAt\" FROM family_events " +
                "WHERE household_id=? AND entity_type='item' AND entity_id=? ORDER BY id DESC", hid, itemId));
        return found;
    }

    @Transactional
    public Map<String, Object> createItem(ItemInput input) {
        Map<String, Object> member = requireAdult();
        long hid = household(member);
        if (input == null) throw error(HttpStatus.BAD_REQUEST, "请填写物品信息");
        String name = required(input.name, 160, "物品名称");
        category(hid, input.categoryId); owner(hid, input.ownerMemberId); photos(hid, input.photoIds);
        int qty = quantity(input.quantity);
        String source = required(input.source, 20, "来源");
        if (!Arrays.asList("existing", "gift", "purchase").contains(source)) throw error(HttpStatus.BAD_REQUEST, "来源无效");
        if ("purchase".equals(source) && input.actualCost == null)
            throw error(HttpStatus.BAD_REQUEST, "购入物品需要填写实际支付金额");
        if ("purchase".equals(source)) receiveLine(hid, input.purchaseLineId, qty, input.categoryId, input.ownerMemberId, name);
        else if (input.purchaseLineId != null) throw error(HttpStatus.BAD_REQUEST, "原有物品和赠与不能关联购入申请");
        long itemId = insert("INSERT INTO family_items(household_id,category_id,owner_member_id,name,location,quantity,unit,source,purchase_line_id,actual_cost,notes,created_by) " +
                        "VALUES (?,?,?,?,?,?,?,?,?,?,?,?)", hid, input.categoryId, input.ownerMemberId, name,
                optional(input.location, 120, "位置"), qty, optional(input.unit, 20, "单位").isEmpty() ? "件" : input.unit.trim(),
                source, input.purchaseLineId, cost(input.actualCost), optional(input.notes, 1000, "备注"), user().getId());
        for (int i = 0; i < input.photoIds.size(); i++)
            db.update("INSERT INTO family_item_photos(item_id,photo_id,sort_order) VALUES (?,?,?)", itemId, input.photoIds.get(i), i);
        log(hid, user().getId(), "item", itemId, "received", "拍照入库 " + qty + " 件");
        return item(itemId);
    }

    /**
     * 改一件已入库的物品。
     *
     * 入库那一刻填的东西不会一直对：名字打错、东西从书房挪进卧室、又买了一个凑成两件。
     * 没有这个方法时，唯一的出路是删掉重建 —— 而照片是必填的，等于得把东西翻出来重拍，
     * 还白白多一条「已删除」记录。所以这里允许改，但改动都记进 family_events，
     * 谁在什么时候把位置从哪儿改到哪儿，物品详情页的「物品记录」里看得见。
     *
     * 两样不给改：
     * - source（来源）。它决定这件东西算不算购入成本，改了报表就对不上账了。
     * - 关联了购入申请的物品，名称/类别/归属/数量锁死 —— 这四项是和申请单核对过的
     *   （见 receiveLine），改了之后 received_quantity 的账就散了。位置、备注、
     *   金额、照片仍然可以改，因为那几项不参与核对。
     */
    @Transactional
    public Map<String, Object> updateItem(long itemId, ItemInput input) {
        Map<String, Object> member = requireAdult();
        long hid = household(member);
        if (input == null) throw error(HttpStatus.BAD_REQUEST, "请填写物品信息");
        Map<String, Object> current = first("SELECT id, name, category_id AS \"categoryId\", owner_member_id AS \"ownerMemberId\", " +
                "location, quantity, unit, actual_cost AS \"actualCost\", notes, purchase_line_id AS \"purchaseLineId\" " +
                "FROM family_items WHERE id=? AND household_id=? AND status='active'", itemId, hid);
        if (current == null) throw error(HttpStatus.NOT_FOUND, "在库物品不存在");
        boolean locked = current.get("purchaseLineId") != null;

        String name = locked ? (String) current.get("name") : required(input.name, 160, "物品名称");
        Long categoryId = locked ? ((Number) current.get("categoryId")).longValue() : input.categoryId;
        Long ownerId = locked ? (current.get("ownerMemberId") == null ? null : ((Number) current.get("ownerMemberId")).longValue())
                : input.ownerMemberId;
        int qty = locked ? ((Number) current.get("quantity")).intValue() : quantity(input.quantity);
        if (!locked) { category(hid, categoryId); owner(hid, ownerId); }
        photos(hid, input.photoIds, itemId);
        String location = optional(input.location, 120, "位置");
        String unit = optional(input.unit, 20, "单位").isEmpty() ? "件" : input.unit.trim();
        String notes = optional(input.notes, 1000, "备注");
        BigDecimal actualCost = cost(input.actualCost);

        db.update("UPDATE family_items SET category_id=?,owner_member_id=?,name=?,location=?,quantity=?,unit=?,actual_cost=?,notes=?,updated_at=? " +
                        "WHERE id=? AND household_id=? AND status='active'",
                categoryId, ownerId, name, location, qty, unit, actualCost, notes, Timestamp.from(Instant.now()), itemId, hid);

        db.update("DELETE FROM family_item_photos WHERE item_id=?", itemId);
        for (int i = 0; i < input.photoIds.size(); i++)
            db.update("INSERT INTO family_item_photos(item_id,photo_id,sort_order) VALUES (?,?,?)", itemId, input.photoIds.get(i), i);

        String changes = describeChanges(current, name, location, qty, unit, actualCost, notes);
        if (!sameId(categoryId, current.get("categoryId")))
            changes = changes.isEmpty() ? "类别有改动" : changes + "，类别有改动";
        if (!sameId(ownerId, current.get("ownerMemberId")))
            changes = changes.isEmpty() ? "归属人有改动" : changes + "，归属人有改动";
        if (!changes.isEmpty()) log(hid, user().getId(), "item", itemId, "updated", changes);
        return item(itemId);
    }

    /** 把这次改了什么写成一句人话，存进物品记录；什么都没改就返回空串，不记流水账。 */
    private String describeChanges(Map<String, Object> before, String name, String location, int qty, String unit,
                                   BigDecimal actualCost, String notes) {
        List<String> parts = new ArrayList<>();
        if (!name.equals(before.get("name"))) parts.add("名称改为「" + name + "」");
        String oldLocation = before.get("location") == null ? "" : before.get("location").toString();
        if (!location.equals(oldLocation))
            parts.add("位置 " + (oldLocation.isEmpty() ? "未填写" : oldLocation) + " → " + (location.isEmpty() ? "未填写" : location));
        int oldQty = ((Number) before.get("quantity")).intValue();
        if (qty != oldQty) parts.add("数量 " + oldQty + " → " + qty);
        String oldUnit = before.get("unit") == null ? "件" : before.get("unit").toString();
        if (!unit.equals(oldUnit)) parts.add("单位 " + oldUnit + " → " + unit);
        BigDecimal oldCost = (BigDecimal) before.get("actualCost");
        if (actualCost == null ? oldCost != null : oldCost == null || actualCost.compareTo(oldCost) != 0)
            parts.add("金额改为 " + (actualCost == null ? "未填写" : actualCost.toPlainString()));
        String oldNotes = before.get("notes") == null ? "" : before.get("notes").toString();
        if (!notes.equals(oldNotes)) parts.add("备注有改动");
        return String.join("，", parts);
    }

    private void receiveLine(long hid, Long lineId, int qty, Long categoryId, Long ownerId, String name) {
        if (lineId == null) throw error(HttpStatus.BAD_REQUEST, "购入物品必须关联已批准的申请");
        Map<String, Object> line = first("SELECT l.id, l.name, l.quantity, l.received_quantity AS \"receivedQuantity\", " +
                "l.category_id AS \"categoryId\", l.owner_member_id AS \"ownerMemberId\", r.id AS \"requestId\", r.status " +
                "FROM family_purchase_lines l JOIN family_purchase_requests r ON r.id=l.request_id " +
                "WHERE l.id=? AND r.household_id=?", lineId, hid);
        if (line == null || !("approved".equals(line.get("status")) || "partial".equals(line.get("status"))))
            throw error(HttpStatus.CONFLICT, "购入申请尚未批准或已经入库");
        if (!name.equals(line.get("name")) || !categoryId.equals(((Number) line.get("categoryId")).longValue()) ||
                !sameId(ownerId, line.get("ownerMemberId")))
            throw error(HttpStatus.BAD_REQUEST, "入库信息与购入申请不一致");
        int received = ((Number) line.get("receivedQuantity")).intValue();
        if (received + qty > ((Number) line.get("quantity")).intValue()) throw error(HttpStatus.CONFLICT, "入库数量超过批准数量");
        int changed = db.update("UPDATE family_purchase_lines SET received_quantity=received_quantity+? WHERE id=? AND received_quantity=?", qty, lineId, received);
        if (changed != 1) throw error(HttpStatus.CONFLICT, "申请正在被其他人入库，请刷新");
        long requestId = ((Number) line.get("requestId")).longValue();
        int remaining = db.queryForObject("SELECT COUNT(*) FROM family_purchase_lines WHERE request_id=? AND received_quantity<quantity", Integer.class, requestId);
        db.update("UPDATE family_purchase_requests SET status=? WHERE id=?", remaining == 0 ? "received" : "partial", requestId);
    }

    private static boolean sameId(Long left, Object right) {
        return left == null ? right == null : right != null && left.longValue() == ((Number) right).longValue();
    }

    @Transactional
    public Map<String, Object> deleteItem(long itemId, String reason) {
        Map<String, Object> member = requireAdult();
        long hid = household(member);
        if (!DELETE_REASONS.contains(reason)) throw error(HttpStatus.BAD_REQUEST, "请选择删除原因");
        Map<String, Object> item = first("SELECT id, purchase_line_id AS \"purchaseLineId\", quantity FROM family_items WHERE id=? AND household_id=? AND status='active'", itemId, hid);
        if (item == null) throw error(HttpStatus.NOT_FOUND, "在库物品不存在");
        db.update("UPDATE family_items SET status='deleted', deleted_reason=?, deleted_at=?, updated_at=? WHERE id=?",
                reason, Timestamp.from(Instant.now()), Timestamp.from(Instant.now()), itemId);
        if ("mistake".equals(reason) && item.get("purchaseLineId") != null) {
            long lineId = ((Number) item.get("purchaseLineId")).longValue();
            int qty = ((Number) item.get("quantity")).intValue();
            db.update("UPDATE family_purchase_lines SET received_quantity=received_quantity-? WHERE id=? AND received_quantity>=?", qty, lineId, qty);
            long received = db.queryForObject("SELECT COALESCE(SUM(received_quantity),0) FROM family_purchase_lines " +
                    "WHERE request_id=(SELECT request_id FROM family_purchase_lines WHERE id=?)", Long.class, lineId);
            db.update("UPDATE family_purchase_requests SET status=? WHERE id=(SELECT request_id FROM family_purchase_lines WHERE id=?)",
                    received == 0 ? "approved" : "partial", lineId);
        }
        log(hid, user().getId(), "item", itemId, "deleted", reason);
        return item(itemId);
    }

    @Transactional
    public Map<String, Object> createPurchase(PurchaseInput input) {
        Map<String, Object> member = requireAdult();
        long hid = household(member);
        if (input == null || input.lines == null || input.lines.isEmpty() || input.lines.size() > 20)
            throw error(HttpStatus.BAD_REQUEST, "申请须包含 1 到 20 件物品");
        long peerCount = db.queryForObject("SELECT COUNT(*) FROM family_members WHERE household_id=? AND role='adult' AND status='active' AND user_id<>?",
                Long.class, hid, user().getId());
        if (peerCount == 0) throw error(HttpStatus.CONFLICT, "请先邀请另一位成年人加入家庭，才能发起互审");
        long requestId = insert("INSERT INTO family_purchase_requests(household_id,requester_id,reason) VALUES (?,?,?)",
                hid, user().getId(), optional(input.reason, 500, "购买理由"));
        for (PurchaseLineInput line : input.lines) {
            if (line == null) throw error(HttpStatus.BAD_REQUEST, "物品信息不能为空");
            category(hid, line.categoryId); owner(hid, line.ownerMemberId);
            insert("INSERT INTO family_purchase_lines(request_id,name,category_id,owner_member_id,quantity,estimated_cost,product_url) " +
                            "VALUES (?,?,?,?,?,?,?)", requestId, required(line.name, 160, "物品名称"), line.categoryId,
                    line.ownerMemberId, quantity(line.quantity), cost(line.estimatedCost), optional(line.productUrl, 500, "商品链接"));
        }
        log(hid, user().getId(), "purchase", requestId, "submitted", "提交购入申请");
        return purchase(requestId);
    }

    public List<Map<String, Object>> purchases() {
        long hid = household(requireMember());
        List<Map<String, Object>> list = rows("SELECT r.id, r.requester_id AS \"requesterId\", u.name AS \"requesterName\", " +
                "r.approver_id AS \"approverId\", r.status, r.reason, r.decision_note AS \"decisionNote\", " +
                "r.created_at AS \"createdAt\", r.decided_at AS \"decidedAt\" " +
                "FROM family_purchase_requests r JOIN users u ON u.id=r.requester_id WHERE r.household_id=? ORDER BY r.id DESC", hid);
        for (Map<String, Object> request : list) request.put("lines", purchaseLines(id(request)));
        return list;
    }

    private Map<String, Object> purchase(long requestId) {
        long hid = household(requireMember());
        Map<String, Object> found = first("SELECT r.id, r.requester_id AS \"requesterId\", u.name AS \"requesterName\", " +
                "r.approver_id AS \"approverId\", r.status, r.reason, r.decision_note AS \"decisionNote\", " +
                "r.created_at AS \"createdAt\", r.decided_at AS \"decidedAt\" " +
                "FROM family_purchase_requests r JOIN users u ON u.id=r.requester_id WHERE r.id=? AND r.household_id=?", requestId, hid);
        if (found == null) throw error(HttpStatus.NOT_FOUND, "购入申请不存在");
        found.put("lines", purchaseLines(requestId));
        return found;
    }

    private List<Map<String, Object>> purchaseLines(long requestId) {
        return rows("SELECT l.id, l.name, l.category_id AS \"categoryId\", c.name AS \"categoryName\", " +
                "l.owner_member_id AS \"ownerMemberId\", m.display_name AS \"ownerName\", l.quantity, " +
                "l.received_quantity AS \"receivedQuantity\", l.estimated_cost AS \"estimatedCost\", l.product_url AS \"productUrl\" " +
                "FROM family_purchase_lines l JOIN family_categories c ON c.id=l.category_id " +
                "LEFT JOIN family_members m ON m.id=l.owner_member_id WHERE l.request_id=? ORDER BY l.id", requestId);
    }

    @Transactional
    public Map<String, Object> decide(long requestId, boolean approve, String note) {
        Map<String, Object> member = requireAdult();
        long hid = household(member);
        Map<String, Object> request = first("SELECT id, requester_id AS \"requesterId\", status FROM family_purchase_requests WHERE id=? AND household_id=?", requestId, hid);
        if (request == null) throw error(HttpStatus.NOT_FOUND, "购入申请不存在");
        if (!"pending".equals(request.get("status"))) throw error(HttpStatus.CONFLICT, "申请已处理");
        if (((Number) request.get("requesterId")).longValue() == user().getId())
            throw error(HttpStatus.FORBIDDEN, "不能审批自己的申请");
        String state = approve ? "approved" : "rejected";
        int changed = db.update("UPDATE family_purchase_requests SET status=?,approver_id=?,decision_note=?,decided_at=? WHERE id=? AND status='pending'",
                state, user().getId(), optional(note, 500, "审批备注"), Timestamp.from(Instant.now()), requestId);
        if (changed != 1) throw error(HttpStatus.CONFLICT, "申请已被处理");
        log(hid, user().getId(), "purchase", requestId, state, optional(note, 500, "审批备注"));
        return purchase(requestId);
    }

    public Map<String, Object> reports() {
        long hid = household(requireMember());
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("activeItems", db.queryForObject("SELECT COUNT(*) FROM family_items WHERE household_id=? AND status='active'", Long.class, hid));
        result.put("activeQuantity", db.queryForObject("SELECT COALESCE(SUM(quantity),0) FROM family_items WHERE household_id=? AND status='active'", Long.class, hid));
        result.put("pendingApprovals", db.queryForObject("SELECT COUNT(*) FROM family_purchase_requests WHERE household_id=? AND status='pending'", Long.class, hid));
        result.put("waitingReceipt", db.queryForObject("SELECT COUNT(*) FROM family_purchase_requests WHERE household_id=? AND status IN ('approved','partial')", Long.class, hid));
        result.put("byCategory", rows("SELECT COALESCE(p.name,c.name) AS name, SUM(i.quantity) AS quantity " +
                "FROM family_items i JOIN family_categories c ON c.id=i.category_id " +
                "LEFT JOIN family_categories p ON p.id=c.parent_id WHERE i.household_id=? AND i.status='active' " +
                "GROUP BY COALESCE(p.name,c.name) ORDER BY quantity DESC", hid));
        result.put("byMember", rows("SELECT COALESCE(m.display_name,'全家共用') AS name, SUM(i.quantity) AS quantity " +
                "FROM family_items i LEFT JOIN family_members m ON m.id=i.owner_member_id " +
                "WHERE i.household_id=? AND i.status='active' GROUP BY COALESCE(m.display_name,'全家共用') ORDER BY quantity DESC", hid));
        result.put("byLocation", rows("SELECT CASE WHEN location='' THEN '未填写' ELSE location END AS name, SUM(quantity) AS quantity " +
                "FROM family_items WHERE household_id=? AND status='active' GROUP BY location ORDER BY quantity DESC", hid));
        result.put("monthlyCost", rows("SELECT EXTRACT(YEAR FROM created_at) AS \"year\", EXTRACT(MONTH FROM created_at) AS \"month\", " +
                "SUM(actual_cost) AS cost FROM family_items WHERE household_id=? AND source='purchase' " +
                "AND (status='active' OR deleted_reason<>'mistake') AND actual_cost IS NOT NULL " +
                "GROUP BY EXTRACT(YEAR FROM created_at),EXTRACT(MONTH FROM created_at) ORDER BY \"year\",\"month\"", hid));
        return result;
    }

    private void log(long hid, long actorId, String entity, long entityId, String action, String detail) {
        db.update("INSERT INTO family_events(household_id,actor_id,entity_type,entity_id,action,detail) VALUES (?,?,?,?,?,?)",
                hid, actorId, entity, entityId, action, detail);
    }
}
