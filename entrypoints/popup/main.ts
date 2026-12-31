import { buildGreeting } from '../../src/shared/greeting'

const target = document.querySelector<HTMLParagraphElement>('#greeting')

if (target) {
  target.textContent = buildGreeting('Noah')
}
