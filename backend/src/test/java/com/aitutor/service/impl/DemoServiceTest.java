package com.aitutor.service.impl;

import com.aitutor.config.FeatureFlags;
import com.aitutor.exception.BusinessException;
import com.aitutor.security.CurrentUser;
import com.aitutor.security.UserContext;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class DemoServiceTest {
    private final ObjectMapper mapper = new ObjectMapper();
    private final JdbcTemplate jdbc = mock(JdbcTemplate.class);
    private final FeatureFlags flags = new FeatureFlags();
    private final DemoService service = new DemoService(flags, jdbc, mapper);

    @BeforeEach void setUp() { UserContext.set(new CurrentUser(7L, "student", "student")); }
    @AfterEach void tearDown() { UserContext.clear(); }

    private JsonNode json(String raw) throws Exception { return mapper.readTree(raw); }

    @Test void disabledDemoRejectsReadAndWritesBeforeAccessingDatabase() throws Exception {
        assertEquals(403, assertThrows(BusinessException.class, () -> service.list(null)).getCode());
        assertEquals(403, assertThrows(BusinessException.class, () -> service.progress("gravity-energy")).getCode());
        assertEquals(403, assertThrows(BusinessException.class, () -> service.saveProgress("gravity-energy", json("{}"))).getCode());
        assertEquals(403, assertThrows(BusinessException.class, () -> service.attempt("gravity-energy", json("{}"))).getCode());
        verifyNoInteractions(jdbc);
    }

    @Test void courseDetailsHaveNoAnswerKeyOrFeedback() throws Exception {
        flags.getFeatures().setDemoEnabled(true);
        JsonNode course = mapper.valueToTree(service.detail("gravity-energy"));
        assertEquals("gravity-energy", course.path("slug").asText());
        assertEquals(3, course.path("question").path("options").size());
        assertFalse(course.toString().contains("correct"));
        assertFalse(course.toString().contains("explanation"));
        assertEquals(404, assertThrows(BusinessException.class, () -> service.detail("unknown")).getCode());
    }

    @Test void mathCourseIsListedSeparatelyAndDoesNotExposeItsAnswer() {
        flags.getFeatures().setDemoEnabled(true);
        assertEquals(4, service.list(null).size());
        assertEquals("linear-function", service.list("math").get(0).slug());
        JsonNode course = mapper.valueToTree(service.detail("linear-function"));
        assertEquals("linear-evaluate", course.path("question").path("id").asText());
        assertFalse(course.toString().contains("correct"));
        assertFalse(course.toString().contains("explanation"));
    }

    @Test void arrayInsertionValidatesIndexAndGradesShiftCount() throws Exception {
        flags.getFeatures().setDemoEnabled(true);
        assertEquals("array-insertion", service.list("computer-science").get(0).slug());
        DemoService.validateState("array-insertion", json("{\"prediction\":\"increase\",\"predictionConfirmed\":true,\"insertIndex\":0,\"activeAttemptRequestId\":null}"));
        DemoService.validateState("array-insertion", json("{\"prediction\":\"increase\",\"predictionConfirmed\":true,\"insertIndex\":4,\"activeAttemptRequestId\":null}"));
        for (String index : new String[] {"-1", "5", "1.5"}) {
            JsonNode bad = json("{\"prediction\":\"increase\",\"predictionConfirmed\":true,\"insertIndex\":" + index + ",\"activeAttemptRequestId\":null}");
            assertEquals(400, assertThrows(BusinessException.class, () -> DemoService.validateState("array-insertion", bad)).getCode());
        }
        JsonNode answer = json("{\"contentVersion\":\"1.0.0\",\"questionId\":\"array-shift-count\",\"answer\":\"3\",\"requestId\":\"d8bc4b25-e299-46be-89aa-cbb7278dab1b\"}");
        assertTrue(service.attempt("array-insertion", answer).correct());
    }

    @Test void memoryCourseValidatesStateAndGradesAddress() throws Exception {
        flags.getFeatures().setDemoEnabled(true);
        assertEquals("memory-read-write", service.list("computer-architecture").get(0).slug());
        DemoService.validateState("memory-read-write", json("{\"prediction\":\"same\",\"predictionConfirmed\":true,\"selected\":3,\"cell0\":0,\"cell1\":35,\"cell2\":8,\"cell3\":255,\"activeAttemptRequestId\":null}"));
        for (String value : new String[] {"-1", "256", "1.5"}) {
            JsonNode bad = json("{\"prediction\":\"same\",\"predictionConfirmed\":true,\"selected\":0,\"cell0\":" + value + ",\"cell1\":35,\"cell2\":8,\"cell3\":21,\"activeAttemptRequestId\":null}");
            assertEquals(400, assertThrows(BusinessException.class, () -> DemoService.validateState("memory-read-write", bad)).getCode());
        }
        JsonNode answer = json("{\"contentVersion\":\"1.0.0\",\"questionId\":\"memory-address\",\"answer\":\"location\",\"requestId\":\"d8bc4b25-e299-46be-89aa-cbb7278dab1b\"}");
        assertTrue(service.attempt("memory-read-write", answer).correct());
    }

    @Test void mathCourseRejectsOutOfRangeAndOtherCourseState() throws Exception {
        flags.getFeatures().setDemoEnabled(true);
        JsonNode bad = json("{\"contentVersion\":\"1.0.0\",\"stateVersion\":1,\"revision\":0,\"state\":{\"prediction\":\"increase\",\"predictionConfirmed\":true,\"k\":3.1,\"b\":0,\"activeAttemptRequestId\":null}}");
        assertEquals(400, assertThrows(BusinessException.class, () -> service.saveProgress("linear-function", bad)).getCode());
        JsonNode gravity = json("{\"contentVersion\":\"1.0.0\",\"stateVersion\":1,\"revision\":0,\"state\":{\"prediction\":\"increase\",\"predictionConfirmed\":true,\"heightM\":1,\"activeAttemptRequestId\":null}}");
        assertEquals(400, assertThrows(BusinessException.class, () -> service.saveProgress("linear-function", gravity)).getCode());
    }

    @Test void mathAnswerIsJudgedAgainstMathQuestionWithoutAcceptingGravityOptions() throws Exception {
        flags.getFeatures().setDemoEnabled(true);
        String requestId = "d8bc4b25-e299-46be-89aa-cbb7278dab1b";
        JsonNode correct = json("{\"contentVersion\":\"1.0.0\",\"questionId\":\"linear-evaluate\",\"answer\":\"5\",\"requestId\":\"" + requestId + "\"}");
        DemoService.Attempt result = service.attempt("linear-function", correct);
        assertTrue(result.correct());
        assertTrue(result.explanation().contains("= 5"));
        JsonNode incorrect = json("{\"contentVersion\":\"1.0.0\",\"questionId\":\"linear-evaluate\",\"answer\":\"3\",\"requestId\":\"" + requestId + "\"}");
        assertFalse(service.attempt("linear-function", incorrect).correct());
        JsonNode gravityAnswer = json("{\"contentVersion\":\"1.0.0\",\"questionId\":\"linear-evaluate\",\"answer\":\"29.4\",\"requestId\":\"" + requestId + "\"}");
        assertEquals(400, assertThrows(BusinessException.class, () -> service.attempt("linear-function", gravityAnswer)).getCode());
    }

    @Test void stateAcceptsBoundaryValuesAndRejectsInvalidOrAdditionalFields() throws Exception {
        DemoService.validateState(json("{\"prediction\":\"increase\",\"predictionConfirmed\":true,\"heightM\":0,\"activeAttemptRequestId\":null}"));
        DemoService.validateState(json("{\"prediction\":null,\"predictionConfirmed\":false,\"heightM\":5,\"activeAttemptRequestId\":null}"));
        for (String bad : new String[] {
                "{\"prediction\":null,\"predictionConfirmed\":true,\"heightM\":2,\"activeAttemptRequestId\":null}",
                "{\"prediction\":\"increase\",\"predictionConfirmed\":true,\"heightM\":5.1,\"activeAttemptRequestId\":null}",
                "{\"prediction\":\"increase\",\"predictionConfirmed\":true,\"heightM\":-0.1,\"activeAttemptRequestId\":null}",
                "{\"prediction\":\"increase\",\"predictionConfirmed\":true,\"heightM\":2,\"activeAttemptRequestId\":\"not-a-uuid\"}",
                "{\"prediction\":\"increase\",\"predictionConfirmed\":true,\"heightM\":2,\"activeAttemptRequestId\":null,\"extra\":1}",
                "{\"prediction\":\"increase\",\"predictionConfirmed\":true,\"heightM\":2}"
        }) assertEquals(400, assertThrows(BusinessException.class, () -> DemoService.validateState(json(bad))).getCode());
    }

    @Test void invalidVersionAndRequestIdCannotWriteToDatabase() throws Exception {
        flags.getFeatures().setDemoEnabled(true);
        JsonNode wrongVersion = json("{\"contentVersion\":\"9\",\"stateVersion\":1,\"revision\":0,\"state\":null}");
        assertEquals(409, assertThrows(BusinessException.class, () -> service.saveProgress("gravity-energy", wrongVersion)).getCode());
        JsonNode badAttempt = json("{\"contentVersion\":\"1.0.0\",\"questionId\":\"height-3m\",\"answer\":\"29.4\",\"requestId\":\"bad\"}");
        assertEquals(400, assertThrows(BusinessException.class, () -> service.attempt("gravity-energy", badAttempt)).getCode());
        verifyNoInteractions(jdbc);
    }

    @Test void enabledCourseStillRequiresLoggedInUser() {
        flags.getFeatures().setDemoEnabled(true);
        UserContext.clear();
        assertEquals(401, assertThrows(BusinessException.class, () -> service.detail("gravity-energy")).getCode());
        verifyNoInteractions(jdbc);
    }
}
