# Daily scrape trigger (AWS)

GitHub never fired the `schedule` trigger of this repository, so AWS starts the workflow instead:

EventBridge Scheduler (06:17 Europe/London) → Lambda `uk-phone-deals-trigger-scrape` → GitHub API `workflow_dispatch` on `deploy.yml`.

## Setup

1. Create a fine-grained GitHub token: only the `uk-phone-deals` repository, permission **Actions: Read and write**.
2. Copy it to the clipboard and store it, without pasting it anywhere else:

   ```sh
   aws ssm put-parameter --profile personal-account --region eu-west-2 \
     --name /uk-phone-deals/github-token --type SecureString --value "$(pbpaste)" --overwrite
   ```

3. Deploy (safe to re-run):

   ```sh
   aws sso login --profile personal-account
   infra/trigger-scrape/deploy.sh
   ```

Test it by hand: `aws lambda invoke --profile personal-account --region eu-west-2 --function-name uk-phone-deals-trigger-scrape /dev/stdout`

## GitHub's own schedule

`deploy.yml` keeps its `schedule` cron and `schedule-probe.yml` runs every 5 minutes, both on purpose, to see the day GitHub starts firing schedules for this repo. Check with:

```sh
gh run list --event schedule --limit 5
```

The first run listed is the day it got fixed. Then delete `schedule-probe.yml` and keep only one daily trigger (this AWS one or the GitHub cron), or the scrape runs twice each morning.
