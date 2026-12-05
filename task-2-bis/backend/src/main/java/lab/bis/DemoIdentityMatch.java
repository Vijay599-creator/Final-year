package lab.bis;

final class DemoIdentityMatch {
    private DemoIdentityMatch() {}

    static int score(String sourceName, String sourceGender, int sourceYear,
                     String verifiedName, String verifiedGender, int verifiedYear) {
        if (!sourceGender.equalsIgnoreCase(verifiedGender)) return 0;
        return (sourceName.strip().equalsIgnoreCase(verifiedName.strip()) ? 80 : 0)
            + (sourceYear == verifiedYear ? 20 : 0);
    }
}
