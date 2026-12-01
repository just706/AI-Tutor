package com.aitutor.vo;

public class AiChatVO {

    private String answer;
    private Long answerId;
    public Long getAnswerId() { return answerId; }
    public void setAnswerId(Long value) { answerId = value; }

    public AiChatVO() {
    }

    public AiChatVO(String answer) {
        this.answer = answer;
    }

    public String getAnswer() {
        return answer;
    }

    public void setAnswer(String answer) {
        this.answer = answer;
    }
}
