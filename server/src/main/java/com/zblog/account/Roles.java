package com.zblog.account;

/**
 * 角色与账号状态的取值，以及两者到 Spring Security 权限的映射。
 *
 * 单独抽出来是因为这几个字符串散落在 AccountService、SecurityConfig、
 * BearerTokenAuthFilter 三处，拼错一个字母就是一个静默的越权。
 */
public final class Roles {

    /** 站长：能进 /admin 改站点配置 */
    public static final String OWNER = "owner";
    /** 注册用户：只能管自己空间里的内容 */
    public static final String READER = "reader";

    public static final String ACTIVE = "active";
    public static final String PENDING = "pending";
    public static final String REJECTED = "rejected";

    /** Spring Security 里的权限名，注意带 ROLE_ 前缀 */
    public static final String ROLE_ADMIN = "ROLE_ADMIN";
    public static final String ROLE_USER = "ROLE_USER";

    private Roles() {}

    public static boolean isOwner(String role) {
        return OWNER.equals(role);
    }

    /**
     * 这个人实际算什么角色。
     *
     * role 和 users.is_owner 是两份表示同一件事的数据，理应一起写。但站长这一行
     * 是 SetPasswordRunner / GithubMigrationRunner 建的，它们比 role 这个字段
     * 早存在，将来也可能有别的路径只翻 is_owner 而忘了 role —— 那种情况下
     * 站长会拿到 reader 权限，把自己锁在后台外面，而且报错只会说"没有权限"。
     *
     * 所以这里以 is_owner 为准兜底：宁可多认一个站长，也不能把唯一的站长挡在外面。
     */
    public static String effectiveRole(com.zblog.domain.User user) {
        if (user == null) return READER;
        return Boolean.TRUE.equals(user.getOwner()) ? OWNER : user.getRole();
    }

    /**
     * 站长拿 ADMIN + USER，普通用户只拿 USER。
     *
     * 站长也给 USER 是为了 /api/me/** 这类「操作自己空间」的接口不必写
     * hasAnyRole('ADMIN','USER') —— 站长本来也有自己的空间。
     */
    public static String[] authoritiesOf(String role) {
        return isOwner(role)
                ? new String[]{ROLE_ADMIN, ROLE_USER}
                : new String[]{ROLE_USER};
    }
}
