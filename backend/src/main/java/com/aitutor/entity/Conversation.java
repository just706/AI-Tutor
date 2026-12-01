package com.aitutor.entity;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableField;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;

import java.time.LocalDateTime;

@TableName("conversation")
public class Conversation {

    @TableId(type = IdType.AUTO)
    private Long id;
    @TableField("user_id")
    private Long userId;
    private String title;
    private String mode;
    @TableField("parent_conversation_id")
    private Long parentConversationId;
    @TableField("parent_message_id")
    private Long parentMessageId;
    public Long getParentConversationId() { return parentConversationId; }
    public void setParentConversationId(Long value) { parentConversationId = value; }
    public Long getParentMessageId() { return parentMessageId; }
    public void setParentMessageId(Long value) { parentMessageId = value; }
    @TableField("teaching_knowledge_point_id")
    private Long teachingKnowledgePointId;
    @TableField("document_ids")
    private String documentIds;
    @TableField("create_time")
    private LocalDateTime createTime;
    @TableField("update_time")
    private LocalDateTime updateTime;

    public Long getId() {
        return id;
    }

    public void setId(Long id) {
        this.id = id;
    }

    public Long getUserId() {
        return userId;
    }

    public void setUserId(Long userId) {
        this.userId = userId;
    }

    public String getTitle() {
        return title;
    }

    public void setTitle(String title) {
        this.title = title;
    }

    public String getMode() {
        return mode;
    }

    public Long getTeachingKnowledgePointId() { return teachingKnowledgePointId; }
    public void setTeachingKnowledgePointId(Long teachingKnowledgePointId) {
        this.teachingKnowledgePointId = teachingKnowledgePointId;
    }

    public void setMode(String mode) {
        this.mode = mode;
    }

    public LocalDateTime getCreateTime() {
        return createTime;
    }

    public String getDocumentIds() { return documentIds; }
    public void setDocumentIds(String documentIds) { this.documentIds = documentIds; }

    public void setCreateTime(LocalDateTime createTime) {
        this.createTime = createTime;
    }

    public LocalDateTime getUpdateTime() {
        return updateTime;
    }

    public void setUpdateTime(LocalDateTime updateTime) {
        this.updateTime = updateTime;
    }
}
