# Mobile release policy

The default is off. Configure MOBILE_BUILD_POLICY once in the service environment with an absolute path to a private JSON file outside the web root. The administrator owns the directory and file. Grant the backend read access only (directory 0750 and file 0640). There is no write endpoint.

    {"android":{"minimum":0,"recommended":0,"confirmed_public":0}}

Add an ios object with the same fields and apple_id set to the numeric App Store ID as a string. Use integer Android versionCode or iOS CFBundleVersion values. Do not use a marketing version. Check the store listing for every supported region after rollout reaches 100%. Set confirmed_public to that build only after confirming availability. Set recommended at or below that number, then minimum at or below recommended. Zero minimum disables enforcement. Replace the file atomically. Check GET /mobile-builds before announcing a change. To roll back replace the file with {}.

The next launch or foreground refresh reads this file. A missing, invalid or inaccessible policy leaves the app usable. Optional reminders appear only on the Settings tab. A build predating the update checker cannot display these notices.

Test APKs use build number 1 and can't be updated from the store. Point them at a test server, or a minimum above 1 on the live server locks them out.
