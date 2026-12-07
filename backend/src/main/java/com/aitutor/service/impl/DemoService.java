package com.aitutor.service.impl;

import com.aitutor.config.FeatureFlags;
import com.aitutor.exception.BusinessException;
import com.aitutor.security.UserContext;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Set;
import java.util.UUID;

@Service
public class DemoService {
    private static final String GRAVITY = "gravity-energy";
    private static final String LINEAR = "linear-function";
    private static final String ARRAY = "array-insertion";
    private static final String MEMORY = "memory-read-write";
    private final FeatureFlags flags;
    private final JdbcTemplate jdbc;
    private final ObjectMapper mapper;

    public record Option(String value, String label) {}
    public record Question(String id, String prompt, List<Option> options) {}
    public record Course(String slug, String contentVersion, String subject, String title,
                         String summary, String template, Question question) {}
    public record Attempt(String questionId, String answer, boolean correct, String explanation, String requestId) {}
    public record Progress(String contentVersion, int stateVersion, long revision, JsonNode state, Attempt lastAttempt) {}
    private record Definition(Course course, String correctAnswer, String explanation) {}
    private record StoredAttempt(String slug, String contentVersion, Attempt result) {}
    private record StoredProgress(String contentVersion, int stateVersion, long revision, String stateJson) {}

    public DemoService(FeatureFlags flags, JdbcTemplate jdbc, ObjectMapper mapper) {
        this.flags = flags;
        this.jdbc = jdbc;
        this.mapper = mapper;
    }

    public List<Course> list(String subject) {
        requireEnabled();
        return List.of(definition(GRAVITY).course(), definition(LINEAR).course(), definition(ARRAY).course(), definition(MEMORY).course()).stream()
                .filter(course -> subject == null || subject.isBlank() || course.subject().equals(subject)).toList();
    }

    public Course detail(String slug) {
        return requireCourse(slug).course();
    }

    private static Definition definition(String slug) {
        if (GRAVITY.equals(slug)) return new Definition(new Course(GRAVITY, "1.0.0", "physics", "高度和重力势能", "调整高度，观察重力势能如何变化。",
                GRAVITY, new Question("height-3m", "质量仍为 1 kg 的物体位于离地面 3 m 处，重力势能是多少？",
                List.of(new Option("9.8", "9.8 J"), new Option("19.6", "19.6 J"), new Option("29.4", "29.4 J")))),
                "29.4", "E = mgh = 1 kg × 9.8 N/kg × 3 m = 29.4 J。");
        if (LINEAR.equals(slug)) return new Definition(new Course(LINEAR, "1.0.0", "math", "一次函数的图像", "调整斜率和截距，观察直线如何变化。",
                LINEAR, new Question("linear-evaluate", "当 y = 2x + 1，x = 2 时，y 等于多少？",
                List.of(new Option("3", "3"), new Option("5", "5"), new Option("7", "7")))),
                "5", "把 x = 2 代入 y = 2x + 1，得到 y = 2 × 2 + 1 = 5。");
        if (ARRAY.equals(slug)) return new Definition(new Course(ARRAY, "1.0.0", "computer-science", "数组中的插入", "选择插入位置，观察顺序表中的元素如何移动。",
                ARRAY, new Question("array-shift-count", "长度为 4 的顺序表在索引 1 插入一个元素，需要向右移动几个原有元素？",
                List.of(new Option("1", "1 个"), new Option("3", "3 个"), new Option("4", "4 个")))),
                "3", "原索引 1、2、3 的三个元素向右移动，腾出索引 1。这里假设已有足够容量。");
        if (MEMORY.equals(slug)) return new Definition(new Course(MEMORY, "1.0.0", "computer-architecture", "CPU 如何读写存储器", "选择地址，观察数据的读取与写入。", MEMORY,
                new Question("memory-address", "存储器中的地址表示什么？", List.of(new Option("location", "存储单元的位置"), new Option("data", "单元中保存的数据"), new Option("cpu", "CPU 的运算结果")))),
                "location", "地址用于定位存储单元；单元中保存的是数据。写入数据时地址不变。");
        throw new BusinessException(404, "演示课程不存在。");
    }

    public Progress progress(String slug) {
        Definition def = requireCourse(slug);
        String version = def.course().contentVersion();
        long userId = UserContext.getRequired().getId();
        List<StoredProgress> rows = jdbc.query("SELECT content_version,state_version,revision,state_json FROM interactive_demo_progress WHERE user_id=? AND demo_slug=?",
                (rs, row) -> new StoredProgress(rs.getString(1), rs.getInt(2), rs.getLong(3), rs.getString(4)), userId, slug);
        if (rows.isEmpty()) return new Progress(version, 1, 0, null, null);
        StoredProgress saved = rows.get(0);
        if (!version.equals(saved.contentVersion()) || saved.stateVersion() != 1)
            throw new BusinessException(409, "保存的进度与当前课程版本不兼容，请联系管理员；原记录仍保留。");
        JsonNode state = readState(slug, saved.stateJson());
        JsonNode active = state.get("activeAttemptRequestId");
        if (active.isNull()) return new Progress(version, 1, saved.revision(), state, null);
        List<Attempt> last = jdbc.query("SELECT question_id,answer,correct,explanation,request_id FROM interactive_demo_attempt WHERE user_id=? AND demo_slug=? AND content_version=? AND request_id=?",
                (rs, row) -> new Attempt(rs.getString(1), rs.getString(2), rs.getBoolean(3), rs.getString(4), rs.getString(5)), userId, slug, version, active.textValue());
        if (last.size() != 1) throw new BusinessException(500, "保存的作答记录无法读取，请联系管理员。");
        return new Progress(version, 1, saved.revision(), state, last.get(0));
    }

    @Transactional
    public Progress saveProgress(String slug, JsonNode body) {
        Definition def = requireCourse(slug);
        String version = def.course().contentVersion();
        long userId = UserContext.getRequired().getId();
        requireKeys(body, Set.of("contentVersion", "stateVersion", "revision", "state"));
        requireVersion(body, version);
        JsonNode rev = body.get("revision");
        if (rev == null || !rev.isIntegralNumber() || !rev.canConvertToLong() || rev.longValue() < 0 || rev.longValue() == Long.MAX_VALUE)
            throw invalid();
        JsonNode state = body.get("state");
        validateState(slug, state);
        JsonNode active = state.get("activeAttemptRequestId");
        if (!active.isNull()) {
            List<Integer> matches = jdbc.query("SELECT 1 FROM interactive_demo_attempt WHERE user_id=? AND demo_slug=? AND content_version=? AND request_id=?",
                    (rs, row) -> rs.getInt(1), userId, slug, version, active.textValue());
            if (matches.isEmpty()) throw invalid();
        }
        String json;
        try { json = mapper.writeValueAsString(state); }
        catch (JsonProcessingException e) { throw invalid(); }
        if (json.length() > 1024) throw invalid();
        long revision = rev.longValue();
        if (revision == 0) {
            try {
                jdbc.update("INSERT INTO interactive_demo_progress(user_id,demo_slug,content_version,state_version,state_json,revision) VALUES(?,?,?,?,?,1)",
                        userId, slug, version, 1, json);
            } catch (DuplicateKeyException ex) { throw conflict(); }
        } else {
            int updated = jdbc.update("UPDATE interactive_demo_progress SET state_json=?,revision=revision+1 WHERE user_id=? AND demo_slug=? AND content_version=? AND state_version=1 AND revision=?",
                    json, userId, slug, version, revision);
            if (updated != 1) throw conflict();
        }
        return progress(slug);
    }

    @Transactional
    public Attempt attempt(String slug, JsonNode body) {
        Definition def = requireCourse(slug);
        Course course = def.course();
        String version = course.contentVersion();
        String question = course.question().id();
        long userId = UserContext.getRequired().getId();
        requireKeys(body, Set.of("contentVersion", "questionId", "answer", "requestId"));
        if (!textEquals(body.get("contentVersion"), version)) throw conflict();
        if (!textEquals(body.get("questionId"), question)) throw invalid();
        JsonNode answer = body.get("answer");
        JsonNode requestId = body.get("requestId");
        if (answer == null || !answer.isTextual() || course.question().options().stream().noneMatch(option -> option.value().equals(answer.textValue())) || !validUuid(requestId)) throw invalid();
        Attempt result = new Attempt(question, answer.textValue(), def.correctAnswer().equals(answer.textValue()), def.explanation(), requestId.textValue());
        try {
            jdbc.update("INSERT INTO interactive_demo_attempt(user_id,demo_slug,content_version,question_id,request_id,answer,correct,explanation) VALUES(?,?,?,?,?,?,?,?)",
                    userId, slug, version, question, result.requestId(), result.answer(), result.correct(), result.explanation());
            return result;
        } catch (DuplicateKeyException ex) {
            List<StoredAttempt> existing = jdbc.query("SELECT demo_slug,content_version,question_id,answer,correct,explanation,request_id FROM interactive_demo_attempt WHERE user_id=? AND request_id=? FOR UPDATE",
                    (rs, row) -> new StoredAttempt(rs.getString(1), rs.getString(2), new Attempt(rs.getString(3), rs.getString(4), rs.getBoolean(5), rs.getString(6), rs.getString(7))), userId, result.requestId());
            if (existing.size() != 1 || !slug.equals(existing.get(0).slug()) || !version.equals(existing.get(0).contentVersion())
                    || !question.equals(existing.get(0).result().questionId()) || !result.answer().equals(existing.get(0).result().answer())) throw conflict();
            return existing.get(0).result();
        }
    }

    private void requireEnabled() {
        if (!flags.isDemoEnabled()) throw new BusinessException(403, "互动演示暂未开放。");
        UserContext.getRequired();
    }
    private Definition requireCourse(String slug) {
        requireEnabled();
        return definition(slug);
    }
    private static void requireVersion(JsonNode body, String version) {
        if (!textEquals(body.get("contentVersion"), version)) throw conflict();
        JsonNode v = body.get("stateVersion");
        if (v == null || !v.isInt() || v.intValue() != 1) throw conflict();
    }
    static void validateState(JsonNode state) {
        validateState(GRAVITY, state);
    }
    static void validateState(String slug, JsonNode state) {
        if (MEMORY.equals(slug)) {
            requireKeys(state, Set.of("prediction", "predictionConfirmed", "selected", "cell0", "cell1", "cell2", "cell3", "activeAttemptRequestId"));
            validateCommon(state);
            for (String key : List.of("selected", "cell0", "cell1", "cell2", "cell3")) {
                JsonNode value = state.get(key);
                if (!value.isInt() || !inRange(value, 0, key.equals("selected") ? 3 : 255)) throw invalid();
            }
            return;
        }
        if (ARRAY.equals(slug)) {
            requireKeys(state, Set.of("prediction", "predictionConfirmed", "insertIndex", "activeAttemptRequestId"));
            validateCommon(state);
            JsonNode index = state.get("insertIndex");
            if (!index.isInt() || !inRange(index, 0, 4)) throw invalid();
            return;
        }
        if (LINEAR.equals(slug)) {
            requireKeys(state, Set.of("prediction", "predictionConfirmed", "k", "b", "activeAttemptRequestId"));
            validateCommon(state);
            if (!inRange(state.get("k"), -3, 3) || !inRange(state.get("b"), -3, 3)) throw invalid();
            return;
        }
        requireKeys(state, Set.of("prediction", "predictionConfirmed", "heightM", "activeAttemptRequestId"));
        validateCommon(state);
        if (!inRange(state.get("heightM"), 0, 5)) throw invalid();
    }
    private static void validateCommon(JsonNode state) {
        JsonNode prediction = state.get("prediction"), confirmed = state.get("predictionConfirmed"), active = state.get("activeAttemptRequestId");
        if (!(prediction.isNull() || (prediction.isTextual() && Set.of("increase", "same", "decrease").contains(prediction.textValue())))
                || !confirmed.isBoolean() || (confirmed.booleanValue() && prediction.isNull())
                || !(active.isNull() || validUuid(active))) throw invalid();
    }
    private static boolean inRange(JsonNode value, double min, double max) {
        return value.isNumber() && Double.isFinite(value.doubleValue()) && value.doubleValue() >= min && value.doubleValue() <= max;
    }
    private static void requireKeys(JsonNode node, Set<String> expected) {
        if (node == null || !node.isObject() || node.size() != expected.size()) throw invalid();
        node.fieldNames().forEachRemaining(name -> { if (!expected.contains(name)) throw invalid(); });
        for (String key : expected) if (!node.has(key)) throw invalid();
    }
    private static boolean validUuid(JsonNode node) {
        if (node == null || !node.isTextual() || node.textValue().length() != 36) return false;
        try { return UUID.fromString(node.textValue()).toString().equals(node.textValue()); }
        catch (IllegalArgumentException ex) { return false; }
    }
    private static boolean textEquals(JsonNode node, String value) { return node != null && node.isTextual() && value.equals(node.textValue()); }
    private JsonNode readState(String slug, String value) {
        try { JsonNode state = mapper.readTree(value); validateState(slug, state); return state; }
        catch (Exception ex) { throw new BusinessException(500, "无法读取演示进度。"); }
    }
    private static BusinessException invalid() { return new BusinessException(400, "演示请求无效。"); }
    private static BusinessException conflict() { return new BusinessException(409, "演示进度或请求已变化，请刷新后重试。"); }
}
