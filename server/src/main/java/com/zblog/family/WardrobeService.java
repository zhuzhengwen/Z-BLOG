package com.zblog.family;

import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

@Service
public class WardrobeService {
    private static final List<String> CATEGORIES = Arrays.asList(
            "上衣", "裤装", "裙装", "外套", "鞋子", "袜子", "帽子", "包袋", "配饰", "其他");

    private final JdbcTemplate db;
    private final FamilyService family;
    private final FamilyPhotoService photos;

    public WardrobeService(JdbcTemplate db, FamilyService family, FamilyPhotoService photos) {
        this.db = db;
        this.family = family;
        this.photos = photos;
    }

    public Map<String, Object> overview() {
        Map<String, Object> membership = family.myMembership();
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("membership", membership);
        result.put("categories", CATEGORIES);
        if (membership == null || !"active".equals(membership.get("status"))) {
            result.put("members", Collections.emptyList());
            result.put("garments", Collections.emptyList());
            result.put("outfits", Collections.emptyList());
            return result;
        }

        long household = household(membership);
        result.put("members", db.queryForList(
                "SELECT id, display_name AS \"displayName\" FROM family_members"
                        + " WHERE household_id=? AND status='active' ORDER BY id", household));
        result.put("garments", db.queryForList("SELECT id, name, category, notes, owner_member_id AS \"ownerMemberId\","
                + " photo_id AS \"photoId\" FROM wardrobe_garments WHERE household_id=? ORDER BY id DESC", household));

        List<Map<String, Object>> outfits = db.queryForList(
                "SELECT id, name, notes FROM wardrobe_outfits WHERE household_id=? ORDER BY id DESC", household);
        Map<Long, List<Long>> pieces = new LinkedHashMap<>();
        db.query("SELECT outfit_id, garment_id FROM wardrobe_outfit_garments"
                + " WHERE household_id=? ORDER BY outfit_id, sort_order", row -> {
            pieces.computeIfAbsent(row.getLong("outfit_id"), key -> new ArrayList<>()).add(row.getLong("garment_id"));
        }, household);
        for (Map<String, Object> outfit : outfits) {
            long id = ((Number) outfit.get("id")).longValue();
            outfit.put("garmentIds", pieces.getOrDefault(id, Collections.emptyList()));
        }
        result.put("outfits", outfits);
        return result;
    }

    @Transactional
    public Map<String, Object> saveGarment(GarmentInput input, MultipartFile file) {
        long household = lockHousehold();
        String name = FamilyService.required(input.name, 80, "衣物名称");
        String notes = FamilyService.optional(input.notes, 400, "备注");
        if (!CATEGORIES.contains(input.category)) throw invalid("请选择衣物分类");
        if (input.ownerMemberId != null && !exists(
                "SELECT id FROM family_members WHERE household_id=? AND id=? AND status='active'",
                household, input.ownerMemberId)) throw invalid("请选择本家庭成员");

        Long photoId = input.id == null ? null : garmentPhoto(household, input.id);
        Long previousPhoto = photoId;
        if (file != null) {
            photoId = ((Number) photos.upload(file).get("id")).longValue();
            db.update("UPDATE family_photos SET purpose='wardrobe' WHERE id=?", photoId);
        } else if (input.removePhoto) {
            photoId = null;
        }
        long id;
        if (input.id == null) {
            id = family.insert("INSERT INTO wardrobe_garments(household_id,owner_member_id,name,category,notes,photo_id)"
                    + " VALUES (?,?,?,?,?,?)", household, input.ownerMemberId, name, input.category, notes, photoId);
        } else {
            id = input.id;
            db.update("UPDATE wardrobe_garments SET owner_member_id=?,name=?,category=?,notes=?,photo_id=?"
                    + " WHERE household_id=? AND id=?", input.ownerMemberId, name, input.category, notes, photoId, household, id);
        }
        if (previousPhoto != null && !previousPhoto.equals(photoId)) deletePhoto(household, previousPhoto);
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("id", id);
        result.put("photoId", photoId);
        return result;
    }

    @Transactional
    public void deleteGarment(long id) {
        long household = lockHousehold();
        Long photoId = garmentPhoto(household, id);
        db.update("DELETE FROM wardrobe_garments WHERE household_id=? AND id=?", household, id);
        if (photoId != null) deletePhoto(household, photoId);
    }

    @Transactional
    public Map<String, Long> saveOutfit(OutfitInput input) {
        long household = lockHousehold();
        String name = FamilyService.required(input.name, 80, "搭配名称");
        String notes = FamilyService.optional(input.notes, 400, "备注");
        if (input.garmentIds == null || input.garmentIds.isEmpty() || input.garmentIds.size() > 24) {
            throw invalid("请选择 1 至 24 件衣物");
        }
        Set<Long> selected = new LinkedHashSet<>(input.garmentIds);
        for (Long garmentId : selected) {
            if (garmentId == null || !exists("SELECT id FROM wardrobe_garments WHERE household_id=? AND id=?",
                    household, garmentId)) throw invalid("搭配中有衣物已移除或不属于当前家庭，请刷新后重选");
        }

        long id;
        if (input.id == null) {
            id = family.insert("INSERT INTO wardrobe_outfits(household_id,name,notes) VALUES (?,?,?)", household, name, notes);
        } else {
            id = input.id;
            if (db.update("UPDATE wardrobe_outfits SET name=?,notes=? WHERE household_id=? AND id=?",
                    name, notes, household, id) != 1) throw missing("这套搭配已移除");
            db.update("DELETE FROM wardrobe_outfit_garments WHERE household_id=? AND outfit_id=?", household, id);
        }
        int order = 0;
        for (Long garmentId : selected) {
            db.update("INSERT INTO wardrobe_outfit_garments(household_id,outfit_id,garment_id,sort_order)"
                    + " VALUES (?,?,?,?)", household, id, garmentId, order++);
        }
        return Collections.singletonMap("id", id);
    }

    @Transactional
    public void deleteOutfit(long id) {
        long household = lockHousehold();
        if (db.update("DELETE FROM wardrobe_outfits WHERE household_id=? AND id=?", household, id) != 1) {
            throw missing("这套搭配已移除");
        }
    }

    private long lockHousehold() {
        long household = household(family.requireAdult());
        // 保存搭配与删除衣物串行处理，避免并发时引用刚被移除的衣物。
        db.queryForObject("SELECT id FROM family_households WHERE id=? FOR UPDATE", Long.class, household);
        return household;
    }

    private long household(Map<String, Object> membership) {
        return ((Number) membership.get("householdId")).longValue();
    }

    private boolean exists(String sql, long household, long id) {
        return !db.queryForList(sql, Long.class, household, id).isEmpty();
    }

    private Long garmentPhoto(long household, long garmentId) {
        List<Long> ids = db.queryForList("SELECT photo_id FROM wardrobe_garments WHERE household_id=? AND id=?",
                Long.class, household, garmentId);
        if (ids.isEmpty()) throw missing("这件衣物已移除");
        return ids.get(0);
    }

    private void deletePhoto(long household, long photoId) {
        // 只有衣橱保存接口能挂接照片，衣物照片不与家庭物品共用。
        String key = (String) family.photo(photoId).get("storageKey");
        if (db.update("DELETE FROM family_photos WHERE household_id=? AND id=? AND purpose='wardrobe'",
                household, photoId) == 1) photos.removeAfterCommit(key);
    }

    private ResponseStatusException invalid(String message) {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, message);
    }

    private ResponseStatusException missing(String message) {
        return new ResponseStatusException(HttpStatus.NOT_FOUND, message);
    }

    public static class GarmentInput {
        public Long id;
        public Long ownerMemberId;
        public String name;
        public String category;
        public String notes;
        public boolean removePhoto;
    }

    public static class OutfitInput {
        public Long id;
        public String name;
        public String notes;
        public List<Long> garmentIds;
    }
}
