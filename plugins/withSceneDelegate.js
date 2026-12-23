/**
 * Adopts the UIScene lifecycle on iOS.
 *
 * Apps built with Xcode 27 that still create their window in
 * `application(_:didFinishLaunchingWithOptions:)` are stopped at launch on
 * iOS 27 (`_UIApplicationEvaluateRuntimeIssueForNoSceneLifecycleAdoption`,
 * a SIGTRAP before the first frame). Expo SDK 57's AppDelegate template is
 * one of those, so this plugin moves the window into a SceneDelegate:
 *
 * 1. Info.plist gets a single-scene manifest naming `SceneDelegate`.
 * 2. AppDelegate keeps building the React Native factory at launch, but no
 *    longer makes a window or starts React Native.
 * 3. SceneDelegate makes the window for its scene and starts React Native in
 *    it, passing a cold-launch link on as `launchOptions` (where
 *    `Linking.getInitialURL` looks for it). Later links (the sign-in
 *    callback, an EPUB opened in place from Files, a widget tap) arrive at the
 *    scene, not the app, so they are handed back to the AppDelegate's own
 *    `open url` / `continue userActivity`, which already route them to Expo's
 *    subscribers and `RCTLinkingManager`.
 *
 * Remove this when the Expo template adopts scenes itself.
 */
const fs = require("fs");
const path = require("path");
const { IOSConfig, withAppDelegate, withDangerousMod, withInfoPlist, withXcodeProject } = require("expo/config-plugins");

const SCENE_DELEGATE = `import UIKit
import React

/// The app's one window scene. Written by plugins/withSceneDelegate.js; see there for why.
class SceneDelegate: UIResponder, UIWindowSceneDelegate {
  var window: UIWindow?

  func scene(
    _ scene: UIScene,
    willConnectTo session: UISceneSession,
    options connectionOptions: UIScene.ConnectionOptions
  ) {
    guard let windowScene = scene as? UIWindowScene,
          let appDelegate = UIApplication.shared.delegate as? AppDelegate,
          let factory = appDelegate.reactNativeFactory else { return }

    let window = UIWindow(windowScene: windowScene)
    self.window = window
    appDelegate.window = window

    // A link that launched the app comes with the scene, not the app. Put it
    // where RCTLinkingManager's getInitialURL reads it.
    var launchOptions: [UIApplication.LaunchOptionsKey: Any] = [:]
    if let url = connectionOptions.urlContexts.first?.url {
      launchOptions[.url] = url
    }
    if let activity = connectionOptions.userActivities.first {
      launchOptions[.userActivityDictionary] = ["UIApplicationLaunchOptionsUserActivityKey": activity]
    }

    factory.startReactNative(withModuleName: "main", in: window, launchOptions: launchOptions)
  }

  func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
    let app = UIApplication.shared
    for context in URLContexts {
      var options: [UIApplication.OpenURLOptionsKey: Any] = [.openInPlace: context.options.openInPlace]
      if let source = context.options.sourceApplication {
        options[.sourceApplication] = source
      }
      _ = app.delegate?.application?(app, open: context.url, options: options)
    }
  }

  func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
    let app = UIApplication.shared
    _ = app.delegate?.application?(app, continue: userActivity, restorationHandler: { _ in })
  }
}
`;

const WINDOW_BLOCK =
  /#if os\(iOS\) \|\| os\(tvOS\)\s*\n\s*window = UIWindow\(frame: UIScreen\.main\.bounds\)\s*\n\s*factory\.startReactNative\([\s\S]*?\)\s*\n#endif\n/;

const withSceneManifest = (config) =>
  withInfoPlist(config, (config) => {
    config.modResults.UIApplicationSceneManifest = {
      UIApplicationSupportsMultipleScenes: false,
      UISceneConfigurations: {
        UIWindowSceneSessionRoleApplication: [
          {
            UISceneConfigurationName: "Default Configuration",
            UISceneDelegateClassName: "$(PRODUCT_MODULE_NAME).SceneDelegate",
          },
        ],
      },
    };
    return config;
  });

const withoutLaunchWindow = (config) =>
  withAppDelegate(config, (config) => {
    const { contents } = config.modResults;
    const marker = "SceneDelegate makes the window";
    if (contents.includes(marker)) return config;
    if (!WINDOW_BLOCK.test(contents)) {
      throw new Error("withSceneDelegate: AppDelegate no longer matches the SDK 57 template; update the plugin.");
    }
    config.modResults.contents = contents.replace(
      WINDOW_BLOCK,
      `    // ${marker} and starts React Native in it (plugins/withSceneDelegate.js).\n`,
    );
    return config;
  });

const withSceneDelegateFile = (config) =>
  withDangerousMod(config, [
    "ios",
    async (config) => {
      const name = IOSConfig.XcodeUtils.getProjectName(config.modRequest.projectRoot);
      const file = path.join(config.modRequest.platformProjectRoot, name, "SceneDelegate.swift");
      fs.writeFileSync(file, SCENE_DELEGATE);
      return config;
    },
  ]);

const withSceneDelegateInProject = (config) =>
  withXcodeProject(config, (config) => {
    const name = IOSConfig.XcodeUtils.getProjectName(config.modRequest.projectRoot);
    const filepath = `${name}/SceneDelegate.swift`;
    if (!config.modResults.hasFile(filepath)) {
      IOSConfig.XcodeUtils.addBuildSourceFileToGroup({ filepath, groupName: name, project: config.modResults });
    }
    return config;
  });

module.exports = function withSceneDelegate(config) {
  config = withSceneManifest(config);
  config = withoutLaunchWindow(config);
  config = withSceneDelegateFile(config);
  return withSceneDelegateInProject(config);
};
