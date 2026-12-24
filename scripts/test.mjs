import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
for(const args of [
  ['scripts/check.mjs'],['--test','tests/publication.test.mjs','tools/room-audit/audit.test.mjs','tests/additional-pages.test.mjs','tests/history-retention.test.mjs','tests/local-observations.test.mjs'],['--test','tests/website.test.mjs','tests/application-information.test.mjs','tests/application-assistant.test.mjs','tests/dev-server.test.mjs','tests/validation-integration.test.mjs'],['--test','tests/mac-trial.test.mjs','tests/alpha02.test.mjs','tests/solo.test.mjs','tests/alpha-alerts.test.mjs','tests/email-subscriptions-ui.test.mjs','tests/email-subscriptions-portal.test.mjs','tests/email-subscriptions.test.mjs','tests/email-integration.test.mjs','tests/email-limits.test.mjs','tests/email-worker.test.mjs','tests/email-cloud-api.test.mjs','tests/email-runtime.test.mjs','tests/email-dispatch.test.mjs','tests/data-contract-v0.test.mjs','tests/v0-consumer.test.mjs'],['tests/parser-regression.mjs'],
  ['tests/legacy/background-tests.mjs'],['tests/legacy/profile-tests.mjs'],
  ['tests/legacy/login-helper-tests.mjs'],['--test','tests/cloud.test.mjs','tests/cloud-refresh.test.mjs','tests/postgres-cleanup.test.mjs','tests/cloud-supervisor.test.mjs','tests/scheduled-edge.test.mjs','tests/cloud-v0.test.mjs','tests/controller.test.mjs','tests/local-targets.test.mjs','tests/public-snapshot.test.mjs','tests/live-accuracy.test.mjs','tests/platform.test.mjs','tests/integration.test.mjs','tests/site-summary.test.mjs','tests/room-planner.test.mjs','tests/dashboard.test.mjs','tests/atlas.test.mjs','tests/od-discovery.test.mjs','tests/student-experience.test.mjs','tests/xior.test.mjs','tests/monitor-scope.test.mjs','tests/catalog-events.test.mjs','tests/maintenance.test.mjs']
]) {
  const result=spawnSync(process.execPath,args,{cwd:root,stdio:'inherit'});
  if(result.status!==0) process.exit(result.status || 1);
}

// GIS generation is Python stdlib only and does not depend on the browser.
for(const args of [
  ['-m','unittest','discover','-s','tests','-p','test_*.py','-v'],
  ['scripts/export_student_housing.py','--check']
]) {
  const result=spawnSync(process.env.GIS_PYTHON || 'python3',args,{cwd:root,stdio:'inherit'});
  if(result.error) console.error(result.error.message);
  if(result.status!==0) process.exit(result.status || 1);
}
