# Changelog

## [0.3.2](https://github.com/isagentready/isagentready-mcp/compare/v0.3.1...v0.3.2) (2026-12-24)

### Bug Fixes

* **deps:** update cross-spawn to 7.1.2 ([6afec93](https://github.com/isagentready/isagentready-mcp/commit/6afec93093e10722d71d96563be64ca423b89873))
* do not show an old scan after a new scan starts ([ab11cd8](https://github.com/isagentready/isagentready-mcp/commit/ab11cd829a51a3ea17069101a2add73113c02d0a))
* keep the not measured status and the reason of an incomplete scan ([d53259d](https://github.com/isagentready/isagentready-mcp/commit/d53259d42d78c9dd72a455966daf3c499d0fdc5a))
* limit the wait after a rate limit to 45 seconds ([3ec1f9c](https://github.com/isagentready/isagentready-mcp/commit/3ec1f9cc4477a476200af29c894e4f678de8f79d))
* pass the value 0 from the Smithery config ([0631a75](https://github.com/isagentready/isagentready-mcp/commit/0631a75ac25bac1c84a7e5bdd23ec7e64c599cd3))
* refresh the rankings after a scan completes ([321e149](https://github.com/isagentready/isagentready-mcp/commit/321e14900eaafce92087b258f0563e630628ba75))
* show measured statuses and check the report before use ([0fe266c](https://github.com/isagentready/isagentready-mcp/commit/0fe266c18738131df120908d355dad436898e62f))
* show the headline categories of methodology 2027-01 ([27dfd4d](https://github.com/isagentready/isagentready-mcp/commit/27dfd4d246e7b5a1d5079d2b49141cde1e051b63))
* turn the cache off when ISAGENTREADY_CACHE_TTL is 0 ([6956e99](https://github.com/isagentready/isagentready-mcp/commit/6956e99633d639f6a91b0523f9e6330ac536e6af))
* use the default for an empty or unreadable setting ([59dda41](https://github.com/isagentready/isagentready-mcp/commit/59dda414057055c7092bd76d407c9808400a1959))

## [0.3.1](https://github.com/BartWaardenburg/isagentready-mcp/compare/v0.3.0...v0.3.1) (2026-11-27)

### Bug Fixes

* copy pnpm-workspace.yaml into the Docker build and build the image in CI ([1864b4c](https://github.com/BartWaardenburg/isagentready-mcp/commit/1864b4cd11eb29e67b1d9c176fc70a7e6f336494))
* keep the server.json description within the 100 character limit of the MCP registry ([1b22dc1](https://github.com/BartWaardenburg/isagentready-mcp/commit/1b22dc19a5faa9110cbce14d416206fe91eefc04))

# [0.3.0](https://github.com/BartWaardenburg/isagentready-mcp/compare/v0.2.0...v0.3.0) (2026-11-27)

### Features

* move to MCP TypeScript SDK v2 and spec 2026-07-28 ([#3](https://github.com/BartWaardenburg/isagentready-mcp/issues/3)) ([7379187](https://github.com/BartWaardenburg/isagentready-mcp/commit/7379187c697a7293ec01e0eae74160a6e4e025d0))

# 0.2.0 (2026-03-02)


### Bug Fixes

* address review findings for spaceship-mcp parity ([6f70420](https://github.com/BartWaardenburg/isagentready-mcp/commit/6f70420baf59131395199b1a50e639a8053413d5))


### Features

* initial MCP server for IsAgentReady API ([74ddc68](https://github.com/BartWaardenburg/isagentready-mcp/commit/74ddc68c1bdd66c8434367d06bea0ebbc0e474ed))
