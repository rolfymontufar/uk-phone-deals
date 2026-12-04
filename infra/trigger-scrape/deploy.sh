#!/usr/bin/env bash
# Creates or updates the daily scrape trigger: a Lambda that starts the GitHub workflow,
# and an EventBridge Scheduler schedule that calls it at 06:17 UK time (GMT or BST).
# The GitHub token is NOT set here: store it once in SSM Parameter Store (see README in this folder).
set -euo pipefail

# Fixed on purpose: a shell-wide AWS_PROFILE (often a work account) must never be picked up here.
PROFILE="personal-account"
REGION="eu-west-2"
EXPECTED_ACCOUNT="975050314308"
NAME="uk-phone-deals-trigger-scrape"
PARAM="/uk-phone-deals/github-token"
SCHEDULE="cron(17 6 * * ? *)"
TZ_NAME="Europe/London"
RUNTIME="nodejs24.x"
aws() { command aws --profile "$PROFILE" --region "$REGION" "$@"; }

ACCOUNT=$(aws sts get-caller-identity --query Account --output text)
if [ "$ACCOUNT" != "$EXPECTED_ACCOUNT" ]; then
  echo "Refusing to deploy: profile $PROFILE is account $ACCOUNT, expected $EXPECTED_ACCOUNT" >&2
  exit 1
fi
PARAM_ARN="arn:aws:ssm:$REGION:$ACCOUNT:parameter$PARAM"
DIR=$(cd "$(dirname "$0")" && pwd)

ensure_role() { # name, trusted service, inline policy json
  if ! aws iam get-role --role-name "$1" >/dev/null 2>&1; then
    aws iam create-role --role-name "$1" --assume-role-policy-document \
      "{\"Version\":\"2012-10-17\",\"Statement\":[{\"Effect\":\"Allow\",\"Principal\":{\"Service\":\"$2\"},\"Action\":\"sts:AssumeRole\"}]}" >/dev/null
    echo "Created role $1"
  fi
  aws iam put-role-policy --role-name "$1" --policy-name inline --policy-document "$3"
}

# Lambda role: write its own logs and read the one token parameter, nothing else.
ensure_role "$NAME-lambda" lambda.amazonaws.com "{\"Version\":\"2012-10-17\",\"Statement\":[
  {\"Effect\":\"Allow\",\"Action\":\"ssm:GetParameter\",\"Resource\":\"$PARAM_ARN\"},
  {\"Effect\":\"Allow\",\"Action\":[\"logs:CreateLogGroup\",\"logs:CreateLogStream\",\"logs:PutLogEvents\"],\"Resource\":\"arn:aws:logs:$REGION:$ACCOUNT:*\"}]}"
LAMBDA_ROLE_ARN="arn:aws:iam::$ACCOUNT:role/$NAME-lambda"

ZIP=$(mktemp -d)/function.zip
(cd "$DIR" && zip -q "$ZIP" index.mjs)
ENV="Variables={REPO=rolfymontufar/uk-phone-deals,WORKFLOW=deploy.yml,REF=main,TOKEN_PARAMETER=$PARAM}"

if aws lambda get-function --function-name "$NAME" >/dev/null 2>&1; then
  aws lambda update-function-code --function-name "$NAME" --zip-file "fileb://$ZIP" >/dev/null
  aws lambda wait function-updated --function-name "$NAME"
  aws lambda update-function-configuration --function-name "$NAME" --runtime "$RUNTIME" --environment "$ENV" >/dev/null
  echo "Updated Lambda $NAME"
else
  sleep 10 # a brand-new IAM role takes a few seconds before Lambda can assume it
  aws lambda create-function --function-name "$NAME" --runtime "$RUNTIME" --handler index.handler \
    --role "$LAMBDA_ROLE_ARN" --zip-file "fileb://$ZIP" --timeout 15 --memory-size 128 --environment "$ENV" >/dev/null
  echo "Created Lambda $NAME"
fi
aws lambda wait function-active-v2 --function-name "$NAME"
LAMBDA_ARN=$(aws lambda get-function --function-name "$NAME" --query Configuration.FunctionArn --output text)

# Scheduler role: may invoke this one function.
ensure_role "$NAME-scheduler" scheduler.amazonaws.com \
  "{\"Version\":\"2012-10-17\",\"Statement\":[{\"Effect\":\"Allow\",\"Action\":\"lambda:InvokeFunction\",\"Resource\":\"$LAMBDA_ARN\"}]}"
SCHEDULER_ROLE_ARN="arn:aws:iam::$ACCOUNT:role/$NAME-scheduler"

SCHEDULE_ARGS=(--name "$NAME" --schedule-expression "$SCHEDULE" --schedule-expression-timezone "$TZ_NAME"
  --flexible-time-window Mode=OFF
  --target "{\"Arn\":\"$LAMBDA_ARN\",\"RoleArn\":\"$SCHEDULER_ROLE_ARN\",\"RetryPolicy\":{\"MaximumRetryAttempts\":3,\"MaximumEventAgeInSeconds\":3600}}")
if aws scheduler get-schedule --name "$NAME" >/dev/null 2>&1; then
  aws scheduler update-schedule "${SCHEDULE_ARGS[@]}" >/dev/null && echo "Updated schedule $NAME"
else
  sleep 10
  aws scheduler create-schedule "${SCHEDULE_ARGS[@]}" >/dev/null && echo "Created schedule $NAME"
fi
echo "Done: $SCHEDULE $TZ_NAME -> $NAME"
