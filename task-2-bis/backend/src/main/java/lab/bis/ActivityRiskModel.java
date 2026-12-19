package lab.bis;

import java.util.Random;

/**
 * Demonstration-only logistic regression trained on synthetic hourly activity.
 * No personal attributes or eligibility inputs are used. Review flags never
 * authorize, reject, or otherwise change a case.
 */
final class ActivityRiskModel {
    static final String VERSION = "synthetic-logistic-v1";
    private static final int TRAINING_ROWS = 800;
    private static final double[] WEIGHTS = train();

    private ActivityRiskModel() {}

    static double score(long signInFailures, long rejectedScans, long cardsIssued) {
        return predict(WEIGHTS, features(signInFailures, rejectedScans, cardsIssued));
    }

    static boolean review(long signInFailures, long rejectedScans, long cardsIssued) {
        return score(signInFailures, rejectedScans, cardsIssued) >= 0.7;
    }

    private static double[] features(long signInFailures, long rejectedScans, long cardsIssued) {
        return new double[] {1, scale(signInFailures), scale(rejectedScans), scale(cardsIssued)};
    }

    private static double scale(long count) {
        return Math.log1p(Math.min(1000, Math.max(0, count)));
    }

    private static double predict(double[] weights, double[] inputs) {
        double logit = 0;
        for (int i = 0; i < weights.length; i++) logit += weights[i] * inputs[i];
        return 1.0 / (1.0 + Math.exp(-logit));
    }

    private static double[] train() {
        Random random = new Random(78234);
        double[][] rows = new double[TRAINING_ROWS][];
        int[] labels = new int[TRAINING_ROWS];
        for (int i = 0; i < rows.length; i++) {
            boolean burst = i % 2 == 0;
            labels[i] = burst ? 1 : 0;
            rows[i] = synthetic(random, burst);
        }
        double[] weights = new double[4];
        for (int epoch = 0; epoch < 2000; epoch++) {
            double[] gradient = new double[4];
            for (int row = 0; row < rows.length; row++) {
                double residual = predict(weights, rows[row]) - labels[row];
                for (int i = 0; i < weights.length; i++) gradient[i] += residual * rows[row][i];
            }
            for (int i = 0; i < weights.length; i++) weights[i] -= 0.15 * gradient[i] / rows.length;
        }
        return weights;
    }

    private static double[] synthetic(Random random, boolean burst) {
        int failures = random.nextInt(4);
        int scans = random.nextInt(4);
        int cards = random.nextInt(7);
        if (burst) {
            switch (random.nextInt(3)) {
                case 0 -> failures += 7 + random.nextInt(15);
                case 1 -> scans += 7 + random.nextInt(15);
                default -> cards += 12 + random.nextInt(20);
            }
        }
        return features(failures, scans, cards);
    }

    // Independent seeded synthetic evaluation. Results are not clinical or
    // production metrics, and are not estimates of actual fraud probability.
    static int[] evaluate() {
        Random random = new Random(58409);
        int[] confusion = new int[4]; // true negative, false positive, false negative, true positive
        for (int i = 0; i < 400; i++) {
            boolean burst = i % 2 == 0;
            boolean flagged = predict(WEIGHTS, synthetic(random, burst)) >= 0.7;
            confusion[(burst ? 2 : 0) + (flagged ? 1 : 0)]++;
        }
        return confusion;
    }
}
