package com.primeton.gocom.lowcode.common;

public class CurrentUser {

    private final String userId;
    private final String creatorName;
    private final String orgId;
    private final String orgName;

    public CurrentUser(String userId, String creatorName, String orgId, String orgName) {
        this.userId = userId;
        this.creatorName = creatorName;
        this.orgId = orgId;
        this.orgName = orgName;
    }

    public String getUserId() {
        return userId;
    }

    public String getCreatorName() {
        return creatorName;
    }

    public String getOrgId() {
        return orgId;
    }

    public String getOrgName() {
        return orgName;
    }
}
