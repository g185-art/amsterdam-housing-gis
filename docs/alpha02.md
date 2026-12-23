# Internal Alpha 0.2 · solo desktop

Winston operates one collector. This package is private. No new account, paid VM, cloud database or public listener is needed. The 72-hour run has not been performed.

## Cost decision · 2026-12-13

Use an existing, already powered desktop with a persistent graphical session. Electricity, connectivity, backup media and existing domain renewal can still cost money. Estimate 2 CPU cores, 4 GB RAM and 10 GB free disk to start. Measure actual browser memory and profile growth on the target. [Oracle Always Free](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm) can reclaim idle machines. [Hosted Actions](https://docs.github.com/en/actions/reference/limits) has job limits and lacks the persistent desktop profile required here. Neither is a reliable unattended replacement. If no suitable device is available, keep local alerts and show stale data during sleep.

Keep browser notifications available locally. For future email, prefer the existing Resend integration only if an existing verified sender domain and a dedicated free account are available. [Resend quota](https://resend.com/docs/knowledge-base/account-quotas-and-limits) covers 100/day and 3,000/month including incoming mail and separate recipients. [Brevo Free](https://help.brevo.com/hc/en-us/articles/208580669-FAQs-What-are-the-limits-of-the-Free-plan) offers 300/day but can queue excess transactional messages for later delivery. This risks obsolete opening alerts. Avoid provider failover, paid upgrades and delayed bulk retries. No provider promises perpetual free delivery.

The private [rehearsal](internal-alpha.md) now counts verification and alert attempts together in local SQLite. Alerts stop at 70 combined attempts per UTC day. Verification can continue to 80 combined attempts. Both stop at 2,400 per UTC month. At 30 single-recipient subscribers two building-wide opening waves can already consume 60 attempts. The remaining capacity depends on verification and retry volume. Read previewBudget in alpha-status. Blocked alerts are skipped. Every attempt consumes budget before I/O. Simulation has no network mail transport. Do not treat these counters as provider usage. Before external testing reconcile real remaining quota, verify sender DNS, suppression and unsubscribe handling, authenticate evidence and recheck current availability at dispatch. Unknown or stale evidence cannot trigger a send. Never send the simulation files.

## Prepare without contacting a source

1. Follow [desktop setup](cloud-computer-snapshot.md) steps 1–3 with Node 24 and the same headed Playwright Chromium. Use a new private profile, export file and data directory. Keep AHI_ALPHA_STATE unset for the observation run. Stop any earlier collector. Do not reuse the simulation profile.
2. From the checkout run the following once. The destination must be absent. No dependency installer or browser is started.

```sh
umask 077
mkdir -p "$HOME/HousingData/od-run"
node deploy/cloud-computer/ourdomain-build.mjs "$HOME/HousingData/od-extension"
```

3. In the private snapshot.env set AHI_EXTENSION_DIR and AHI_COVERAGE_DIR to the absolute paths above. Set HOUSING_PROFILE and HOUSING_SNAPSHOT_FILE to new dedicated paths. Load the variables in a terminal inside the logged-in desktop with `set -a; . "$HOME/.config/housing/snapshot.env"; set +a`. Use the launcher from step 4 of the desktop setup. If manual loading is needed select **od-extension**. Record its own ID, enable localhost export, leave monitoring off, then exit Chromium. The generated copy narrows ACTIVE_SITES, host permissions and content matches. The full catalog can still appear. Notification choices do not select polling targets.
4. Install the services per step 5 and copy housing-coverage.timer into the same user unit directory. Run `systemctl --user daemon-reload`. Verify the real display environment and disable suspend during the run. A user login after reboot is required unless a secure persistent desktop session already exists. Never expose desktop or debugging ports.

## Run only within authorized live scope

Start from a clean campaign directory. Set the dashboard interval to 60 seconds. From the desktop run `systemctl --user enable housing-coverage.timer` and `deploy/cloud-computer/housingctl start`. Start monitoring once in the extension. Confirm exactly the two dedicated tabs for South East and Diemen. Stop immediately on unexpected targets. Respect denials and verification pauses. Never log in, apply or bypass restrictions. Inspect `deploy/cloud-computer/housingctl status` and `journalctl --user -u housing-coverage.service -u housing-chrome.service -u housing-snapshot.service`. First samples can fail until a new export arrives. A timer reads only the local snapshot every minute, independently of the browser. A failed sample exits nonzero and the timer retries. A timer cannot revive a sleeping desktop.

Each building needs at least 821 of 864 five-minute slots in the first 72 hours. Count one fresh complete original observation per slot, including confirmed no availability. Missing time counts against coverage. A sample can miss brief changes. This measures observed coverage, not every scheduled request or proof of a genuine opening. The coverage file contains aggregate timing and slot numbers only. Health also requires a sample within 120 seconds and current evidence for both buildings. Review both healthy and meetsCoverage. Current health can change after the fixed window closes. The window never stops collection. Check website time against the original observation, record errors and compare profile history across an authorized reboot. Preserve experimental labels until opening evidence is confirmed.

Stop with `deploy/cloud-computer/housingctl stop`, then disable housing-coverage.timer and the desktop units if the campaign must stay stopped across login. Archive the private coverage directory with the stopped profile and snapshot per desktop backup instructions. For another run choose an empty coverage directory. For updates build into a new directory and swap directories while stopped, preserving the original absolute load path. Verify extension ID, target scope and snapshot freshness before resuming. Roll back matching extension, profile, coverage data and snapshot together. Never publish these directories.

Offline check only: `node tests/acceptance/extension-snapshot-browser.mjs --alpha --ourdomain` uses a disposable build, synthetic reports and blocked external traffic. Run `node --test tests/alpha02.test.mjs tests/cloud-computer-package.test.mjs` for local logic. Ubuntu systemd, real delivery, real source continuity and public HTTPS remain separate evidence.
