// Starts the "Scrape and deploy" GitHub workflow. Invoked every morning by EventBridge Scheduler,
// because GitHub's own `schedule` trigger never fired for this repository.
import { GetParameterCommand, SSMClient } from '@aws-sdk/client-ssm'

const ssm = new SSMClient({})
const { REPO, WORKFLOW, REF = 'main', TOKEN_PARAMETER } = process.env

export async function handler() {
  const { Parameter } = await ssm.send(new GetParameterCommand({ Name: TOKEN_PARAMETER, WithDecryption: true }))
  const response = await fetch(`https://api.github.com/repos/${REPO}/actions/workflows/${WORKFLOW}/dispatches`, {
    method: 'POST',
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${Parameter.Value}`,
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'scrape-trigger',
    },
    body: JSON.stringify({ ref: REF }),
  })
  // GitHub answers 204 No Content on success. Anything else fails the invocation so it is retried and logged.
  if (response.status !== 204) throw new Error(`GitHub answered ${response.status}: ${await response.text()}`)
  console.log(`Started ${WORKFLOW} on ${REPO}@${REF}`)
  return { started: true }
}
