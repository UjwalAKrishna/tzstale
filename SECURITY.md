# Security Policy

## Supported versions

Only the latest release of tzstale receives security fixes. Older versions are not patched; upgrade to the most recent release.

## Reporting a vulnerability

Please do not open a public issue for security problems.

Report vulnerabilities through GitHub private vulnerability reporting on this repository: go to the **Security** tab and choose **Report a vulnerability**. This keeps the report private between you and the maintainers until a fix is available.

Include:

- the tzstale version (`tzstale --version`) and Node.js version
- the steps or input needed to reproduce the issue
- the impact you expect

You can expect an acknowledgement within a few business days. Confirmed issues are fixed in a new release, and the advisory is published once users have had a reasonable chance to upgrade.

## Scope

tzstale starts the runtimes it finds on `PATH`, in `JAVA_HOME` or in `--target`, and connects to PostgreSQL when `psql` can. Starting a program that you placed on your own `PATH` is not a vulnerability. These are:

- a file in the current directory being executed because tzstale ran there
- a password from a connection string appearing in the output
- output of a runtime that sends control sequences to the terminal
- a zone file or `tzdb.dat` that makes tzstale run code

A wrong or missing rule change is a bug, not a vulnerability. Please open an issue with a link to the release notes.
