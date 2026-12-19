package lab.bis;

import java.util.Arrays;

public final class ActivityRiskModelCheck {
    public static void main(String[] args) {
        int[] result = ActivityRiskModel.evaluate();
        if (ActivityRiskModel.review(0, 0, 0)) throw new AssertionError("Empty activity flagged");
        if (!ActivityRiskModel.review(30, 30, 30)) throw new AssertionError("Burst not flagged");
        if (result[0] + result[1] != 200 || result[2] + result[3] != 200) throw new AssertionError("Invalid evaluation");
        if (result[0] < 170 || result[3] < 100) throw new AssertionError("Synthetic validation below minimum");
        System.out.println("Synthetic confusion matrix [TN, FP, FN, TP]: " + Arrays.toString(result));
    }
}
