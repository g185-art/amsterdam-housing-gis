"""Offline config regression. Does not start Codex, cloud services or provider requests."""
import importlib.util
from pathlib import Path
import tomllib
import unittest

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("start_team_agent", ROOT / "scripts/start-team-agent.py")
launcher = importlib.util.module_from_spec(spec)
spec.loader.exec_module(launcher)


class TeamAgentsTests(unittest.TestCase):
    def test_project_concurrency_cap_and_no_privilege_overrides(self):
        config = tomllib.loads((ROOT / ".codex/config.toml").read_text())
        self.assertEqual(config, {"agents": {"enabled": True, "max_concurrent_threads_per_session": 2}})

    def test_nine_unique_native_agents_with_required_fields(self):
        roles = [tomllib.loads(path.read_text()) for path in (ROOT / ".codex/agents").glob("*.toml")]
        self.assertEqual(len(roles), 9)
        self.assertEqual(len({role["name"] for role in roles}), 9)
        for role in roles:
            self.assertEqual(set(role), {"name", "description", "developer_instructions"})
            self.assertTrue(role["description"])
            self.assertIn("V0", role["developer_instructions"])

    def test_six_leaf_roles_forbid_recursive_delegation(self):
        for path in (ROOT / ".codex/agents").glob("*.toml"):
            role = tomllib.loads(path.read_text())
            if role["name"] not in launcher.LEADS.values():
                self.assertIn("叶子", role["developer_instructions"])
                self.assertIn("禁止调用 spawn_agent", role["developer_instructions"])

    def test_primary_launch_and_safe_argv(self):
        for owner, lead in launcher.LEADS.items():
            args = launcher.command(owner, task='test $HOME "quote"', read_only=True)
            self.assertEqual(args[0], "codex")
            self.assertEqual(args[1:3], ["-C", str(ROOT)])
            override = tomllib.loads(args[4])
            self.assertIn(lead, args[-1])
            self.assertIn("最多同时两个", override["developer_instructions"])
            self.assertEqual(args[5:7], ["--sandbox", "read-only"])
            self.assertIn('test $HOME "quote"', args[-1])

    def test_original_maintenance_instruction_retained(self):
        guide = (ROOT / "AGENTS.md").read_text()
        self.assertIn("skills/housing-platform-maintainer/SKILL.md", guide)
        self.assertIn("Keep changes incremental and use targeted tests.", guide)
        self.assertIn("子智能体全部为叶子", guide)
        self.assertIn("私有试采与公网发布必须隔离", guide)


if __name__ == "__main__":
    unittest.main()
