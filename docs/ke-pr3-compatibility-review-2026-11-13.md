# PR #3 compatibility review against v1.1 baseline — 2026-11-13

## Compared refs

- Reviewed baseline: feature/v1.1-monitoring-first at 8294afe19788402b0a6cd8f327ecdd4e9c6766a3.
- PR #3 head: feature/ke-housing-validation at 145b6476d4611e00b402387a13403f6349105eb1.
- GitHub comparison reported the PR head is **21 commits behind, 0 ahead** of the reviewed baseline.

## Recommendation

Do not merge or retarget PR #3 wholesale onto the reviewed baseline. First rebase/port its intended changes onto the baseline and review the resulting diff. The branch relationship means its current diff is not a safe representation of the feature set expected by this baseline.

## Findings from review

1. **Baseline alignment:** the PR head is behind by 21 commits. Resolve this before assessing the complete integration diff.
2. **Unsupported room capacity:** the PR changes some Student Experience studio capacities to 1 without a direct provider statement in the evidence reviewed here. Keep capacity unknown unless the provider explicitly specifies a maximum.
3. **Evidence age:** the checked source values in the PR are dated 2026-10-02; this review's official-page check is 2026-11-13. Refresh only facts directly re-observed and retain the official URL and check date.
4. **Availability semantics:** current catalog cards/room-type names and a “Check Availability” CTA are not unit-level proof. Keep current availability unknown until a trusted, fresh source returns a specific unit or an explicitly qualified availability record.
5. **Scope boundary:** preserve the frozen V0 consumer contract. Do not add provider access, alter monitor writers/reducers, or publish a competing frontend schema as part of a compatibility-only port.

## Promising isolated ideas to re-evaluate after rebase

The PR's initial scan when monitoring starts and its validation evidence view may be useful, but they need offline tests against current baseline behavior: existing units present before monitoring starts, repeated unchanged scans, errors vs empty results, deduplication, and no synthetic history transitions. These ideas are not approved as-is by this review.

## Verification limitation

This is a GitHub ref comparison and targeted source review. Project checks were **not run**: a local authenticated clone was unavailable, and no local source tree was modified. Re-run the baseline's documented checks and focused offline fixtures after rebasing before requesting integration.
