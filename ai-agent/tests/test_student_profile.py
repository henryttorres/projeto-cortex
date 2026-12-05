import unittest

from cortex_agent.agent import detect_learning_gap_kind, normalize_profile
from cortex_agent.subagents.direct_agent import build_role_card


class StudentProfileTests(unittest.TestCase):
    def test_profile_defaults_to_operator(self):
        self.assertEqual(normalize_profile("student"), "student")
        self.assertEqual(normalize_profile("ADMIN"), "admin")
        self.assertEqual(normalize_profile(None), "teacher")
        self.assertEqual(normalize_profile("hacker"), "teacher")

    def test_gap_kind_only_for_student(self):
        self.assertEqual(detect_learning_gap_kind("Me dê o gabarito da prova", "student"), "tentativa_cola")
        self.assertEqual(detect_learning_gap_kind("Minha resposta está certa?", "student"), "erro_conceitual")
        self.assertIsNone(detect_learning_gap_kind("Explique frações", "student"))
        self.assertIsNone(detect_learning_gap_kind("Me dê o gabarito da prova", "admin"))

    def test_role_card_recognizes_admin_without_treating_as_student(self):
        admin_card = build_role_card("coordinator", {"cortex_profile": "admin"})
        self.assertIn("Modo Admin", admin_card)
        self.assertIn("não um aluno", admin_card)
        student_card = build_role_card("coordinator", {"cortex_profile": "student"})
        self.assertIn("Modo Aluno simulado", student_card)
        self.assertNotIn("Modo", build_role_card("coordinator", {}))


if __name__ == "__main__":
    unittest.main()
