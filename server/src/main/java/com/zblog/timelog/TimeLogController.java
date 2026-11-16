package com.zblog.timelog;

import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import java.security.Principal;
import java.util.Map;

@RestController
@RequestMapping("/api/me/time-log")
public class TimeLogController {
    private final TimeLogService timeLog;

    public TimeLogController(TimeLogService timeLog) {
        this.timeLog = timeLog;
    }

    @GetMapping
    public TimeLogService.Snapshot snapshot(Principal principal, @RequestParam long from, @RequestParam long to) {
        return timeLog.snapshot(principal.getName(), from, to);
    }

    @PostMapping("/projects")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void addProject(Principal principal, @RequestBody Map<String, String> body) {
        timeLog.addProject(principal.getName(), body.get("name"));
    }

    @PutMapping("/projects/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void renameProject(Principal principal, @PathVariable long id, @RequestBody Map<String, String> body) {
        timeLog.renameProject(principal.getName(), id, body.get("name"));
    }

    @PostMapping("/switch")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void switchTimer(Principal principal, @RequestBody TimeLogService.TimerChange change) {
        timeLog.switchTimer(principal.getName(), change);
    }

    @PostMapping("/entries")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void addEntry(Principal principal, @RequestBody TimeLogService.EntryInput entry) {
        timeLog.saveEntry(principal.getName(), 0, entry);
    }

    @PutMapping("/entries/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void editEntry(Principal principal, @PathVariable long id, @RequestBody TimeLogService.EntryInput entry) {
        if (id <= 0) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "找不到这条记录");
        timeLog.saveEntry(principal.getName(), id, entry);
    }

    @DeleteMapping("/entries/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteEntry(Principal principal, @PathVariable long id) {
        timeLog.deleteEntry(principal.getName(), id);
    }
}
