package com.zblog.family;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

import java.util.Map;

@RestController
@RequestMapping("/api/family/wardrobe")
public class WardrobeController {
    private final WardrobeService wardrobe;
    private final ObjectMapper json;

    public WardrobeController(WardrobeService wardrobe, ObjectMapper json) {
        this.wardrobe = wardrobe;
        this.json = json;
    }

    @GetMapping
    public Map<String, Object> overview() {
        return wardrobe.overview();
    }

    @PostMapping(value = "/garments", consumes = MediaType.APPLICATION_JSON_VALUE)
    public Map<String, Object> saveGarment(@RequestBody WardrobeService.GarmentInput input) {
        return wardrobe.saveGarment(input, null);
    }

    @PostMapping(value = "/garments", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public Map<String, Object> saveGarmentWithPhoto(@RequestParam String details, @RequestParam MultipartFile file) {
        try {
            WardrobeService.GarmentInput input = json.readValue(details, WardrobeService.GarmentInput.class);
            if (input == null) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "请填写衣物信息");
            return wardrobe.saveGarment(input, file);
        } catch (JsonProcessingException e) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "衣物信息格式错误");
        }
    }

    @DeleteMapping("/garments/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteGarment(@PathVariable long id) {
        wardrobe.deleteGarment(id);
    }

    @PostMapping("/outfits")
    public Map<String, Long> saveOutfit(@RequestBody WardrobeService.OutfitInput input) {
        return wardrobe.saveOutfit(input);
    }

    @PostMapping("/outfits/{id}/worn")
    public Map<String, Object> markWorn(@PathVariable long id, @RequestBody(required = false) Map<String, String> body) {
        return wardrobe.markWorn(id, body == null ? null : body.get("date"));
    }

    @DeleteMapping("/outfits/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteOutfit(@PathVariable long id) {
        wardrobe.deleteOutfit(id);
    }
}
