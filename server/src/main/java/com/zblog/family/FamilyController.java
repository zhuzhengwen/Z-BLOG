package com.zblog.family;

import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/family")
public class FamilyController {
    private final FamilyService family;
    private final FamilyPhotoService photos;

    public FamilyController(FamilyService family, FamilyPhotoService photos) {
        this.family = family;
        this.photos = photos;
    }

    @GetMapping
    public Map<String, Object> overview() { return family.overview(); }

    @PostMapping
    public Map<String, Object> create(@RequestBody Map<String, String> body) { return family.createHousehold(body.get("name")); }

    @GetMapping("/members")
    public List<Map<String, Object>> members() { return family.members(); }

    @PostMapping("/members/invite")
    public Map<String, Object> invite(@RequestBody Map<String, String> body) { return family.invite(body.get("login")); }

    @PostMapping("/members/accept")
    public Map<String, Object> accept() { return family.acceptInvitation(); }

    @PostMapping("/members/children")
    public Map<String, Object> child(@RequestBody Map<String, String> body) { return family.addChild(body.get("name")); }

    @GetMapping("/categories")
    public List<Map<String, Object>> categories() { return family.categories(); }

    @GetMapping("/items")
    public Map<String, Object> items(@RequestParam(required = false) Long categoryId,
                                     @RequestParam(required = false) Long ownerMemberId,
                                     @RequestParam(required = false) String q,
                                     @RequestParam(defaultValue = "false") boolean deleted,
                                     @RequestParam(defaultValue = "1") int page,
                                     @RequestParam(defaultValue = "30") int perPage) {
        return family.items(categoryId, ownerMemberId, q, deleted, page, perPage);
    }

    @GetMapping("/items/{id}")
    public Map<String, Object> item(@PathVariable long id) { return family.item(id); }

    @PostMapping("/items")
    public Map<String, Object> createItem(@RequestBody FamilyService.ItemInput input) { return family.createItem(input); }

    @PutMapping("/items/{id}")
    public Map<String, Object> updateItem(@PathVariable long id, @RequestBody FamilyService.ItemInput input) {
        return family.updateItem(id, input);
    }

    @PostMapping("/items/{id}/delete")
    public Map<String, Object> deleteItem(@PathVariable long id, @RequestBody Map<String, String> body) {
        return family.deleteItem(id, body.get("reason"));
    }

    @PostMapping(value = "/photos", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public Map<String, Object> upload(@RequestParam("file") MultipartFile file) { return photos.upload(file); }

    @GetMapping(value = "/photos/{id}", produces = MediaType.IMAGE_JPEG_VALUE)
    public ResponseEntity<byte[]> photo(@PathVariable long id) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).contentType(MediaType.IMAGE_JPEG).body(photos.read(id));
    }

    @GetMapping("/purchases")
    public List<Map<String, Object>> purchases() { return family.purchases(); }

    @PostMapping("/purchases")
    public Map<String, Object> purchase(@RequestBody FamilyService.PurchaseInput input) { return family.createPurchase(input); }

    @PostMapping("/purchases/{id}/decision")
    public Map<String, Object> decision(@PathVariable long id, @RequestBody Map<String, Object> body) {
        return family.decide(id, Boolean.TRUE.equals(body.get("approve")),
                body.get("note") == null ? "" : String.valueOf(body.get("note")));
    }

    @GetMapping("/reports")
    public Map<String, Object> reports() { return family.reports(); }
}
