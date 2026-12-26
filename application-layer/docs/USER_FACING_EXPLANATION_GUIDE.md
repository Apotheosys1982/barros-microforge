# User-Facing Explanation Guide

MicroForge has a separate explanation layer for questions from people who do not already understand models, routers, local inference, application registries, validators, receipts, RAG, or vector databases.

The canonical guide is `application-layer/education/microforge-user-guide.v1.json`. `src/application-layer/userEducation.js` classifies explanatory questions and adds a compact teaching packet to Chat grounding.

## Teaching Contract

Chat should:

- begin with a direct plain-English answer;
- explain unfamiliar terms the first time they appear;
- separate the model, provider, and routing gateway;
- describe the request path from question to worker to validation to receipt;
- explain local privacy and cloud cost tradeoffs without absolute promises;
- distinguish the application layer from routing, RAG, LangChain, and vector databases;
- say what is verified, what is possible, and what is not claimed.

The application layer remains the authority for operational facts. The explanation guide makes those facts teachable; it does not replace registry validation, live provider status, artifacts, or receipts.
