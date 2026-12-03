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
