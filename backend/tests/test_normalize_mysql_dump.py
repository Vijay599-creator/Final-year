import importlib.util
import unittest
from pathlib import Path

spec = importlib.util.spec_from_file_location(
    "normalize_mysql_dump", Path(__file__).parent.parent / "scripts" / "normalizeMysqlDump.py"
)
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


class NormalizeMysqlDumpTest(unittest.TestCase):
    def test_redundant_character_set_on_column_types(self):
        for declaration in (b"char(36)", b"varchar(64)", b"text", b"enum('active','inactive')",
                            b"set('a,b','it\\'s','x''y')"):
            implicit = b"  `status` " + declaration + b" COLLATE utf8mb4_unicode_ci NOT NULL,\n"
            explicit = implicit.replace(b" COLLATE", b" CHARACTER SET utf8mb4 COLLATE", 1)
            with self.subTest(declaration=declaration):
                self.assertEqual(module.normalize(implicit), module.normalize(explicit))
                self.assertEqual(module.normalize(explicit), implicit)

    def test_rows_other_charsets_and_default_literals_unchanged(self):
        for line in (
            b"INSERT INTO x VALUES ('CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci');\n",
            b"  `x` char(4) CHARACTER SET latin1 COLLATE latin1_bin,\n",
            b"  `x` char(4) DEFAULT 'CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci',\n",
        ):
            self.assertEqual(module.normalize(line), line)

    def test_different_enum_values_or_collations_do_not_compare_equal(self):
        original = b"  `x` enum('a','b') COLLATE utf8mb4_unicode_ci,\n"
        for changed in (original.replace(b"'a','b'", b"'b','a'"), original.replace(b"unicode_ci", b"bin")):
            self.assertNotEqual(module.normalize(original), module.normalize(changed))


if __name__ == '__main__':
    unittest.main()
