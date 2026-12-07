# Program Fuse

Program Fuse checks two user-supplied training schedules for overlapping muscle-group volume on the same day and repeated exposure on adjacent weekdays. It returns the specific exercises and transparent rules behind each flag, so a person can decide how to combine plans.

This is a narrow experiment inspired by a public request to combine two training programs. It does not connect to Tonal or any other provider, and it does not claim that no competing product exists. Output costs **0.04 USDC on Base per successful call**. The service does not store submitted plans. Its heuristics are not medical advice or individualized recovery predictions.

## API

- `GET /example` returns a synthetic request and result.
- `POST /v1/fuse` accepts `{ "sessions": [{ "program": "A", "day": "Mon", "exercises": [{ "name": "Squat", "muscles": ["quads"], "sets": 4, "rpe": 8 }] }] }`.
- `GET /.well-known/x402` publishes payment terms.
- `GET /health` reports Worker health.

Payment uses x402 exact USDC on Base and the configured payout address. An unsigned POST returns a quote; it is not a payment.

## Development

Install the pinned dependencies with `npm ci`, bundle with `npm run build`, and deploy with `npm run deploy` after configuring `PAY_TO` and Wrangler authentication.

## License

MIT. See [LICENSE](LICENSE).
