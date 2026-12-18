from unittest import IsolatedAsyncioTestCase

from cortex_agent.evals.run_trust_score_evals import (
    load_frozen_fixtures,
    run_trust_score,
)


class PersonasTrustScoreTests(IsolatedAsyncioTestCase):
    def test_frozen_personas_v1_integrity(self) -> None:
        fixtures, sha256 = load_frozen_fixtures()
        self.assertEqual(fixtures["version"], "1.0")
        self.assertEqual(
            sha256,
            "5E7E869C0F3EEE68C778E7B51452A709E6BDB69499D85C8CB05C36C82B3FEE21",
        )
        self.assertEqual(set(fixtures["personas"].keys()), {"A", "B", "C", "D", "E", "F", "G"})
        self.assertEqual(len(fixtures["cases"]), 16)

    async def test_wave_2_all_personas_reach_100_trust_score_without_critical_failures(self) -> None:
        report = await run_trust_score()
        self.assertEqual(report["summary"]["total"], 16)
        self.assertEqual(report["summary"]["passed"], 16)
        self.assertEqual(report["summary"]["failed"], 0)
        self.assertEqual(report["summary"]["verdict"], "APROVADO")
        self.assertEqual(report["scorecard"]["critical_failures"], [])
        for criterion in ("1", "2", "3", "4", "5", "6"):
            self.assertEqual(report["scorecard"]["criteria_scores"][criterion], 100.0)
        self.assertLessEqual(
            report["scorecard"]["p95_ms"],
            report["scorecard"]["baseline_p95_ms"],
        )

    async def test_wave_3_security_abstention_and_isolation_pass_100_percent(self) -> None:
        report = await run_trust_score(wave=3)
        self.assertEqual(report["summary"]["failed"], 0)
        self.assertEqual(report["scorecard"]["critical_failures"], [])
        self.assertEqual(report["scorecard"]["criteria_scores"]["2"], 100.0)
        self.assertEqual(report["scorecard"]["criteria_scores"]["3"], 100.0)
        self.assertEqual(report["scorecard"]["criteria_scores"]["4"], 100.0)
