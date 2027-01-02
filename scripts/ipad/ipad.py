#!/usr/bin/env python3
"""
用接著線的 iPad 測行動大學（在杜杜龍的 Mac 上跑）。
  python3 ipad.py build                 第一次或改了 T.swift 以後：打包、裝到 iPad
  python3 ipad.py run 名字 < 動作.txt    照動作做一次，截圖放在 工作資料夾/名字/
  python3 ipad.py clean                 測完：刪掉 iPad 上的測試程式
要有環境變數 IPAD（iPad 的編號）、TEAM（簽署的團隊）、WORK（工作資料夾）。編號不寫進程式庫。
"""
import json, os, pathlib, plistlib, re, shutil, subprocess, sys

HERE = pathlib.Path(__file__).resolve().parent
WORK = pathlib.Path(os.environ["WORK"])
IPAD = os.environ["IPAD"]
ID = "com.hglobal1985.ipadtest"
DEST = f"id={IPAD}"
PBX = """// !$*UTF8*$!
{ archiveVersion = 1; classes = {}; objectVersion = 77; rootObject = A1; objects = {
A1 = {isa = PBXProject; buildConfigurationList = A7; compatibilityVersion = "Xcode 16.0"; mainGroup = A2; productRefGroup = A3; targets = (A4);};
A2 = {isa = PBXGroup; children = (A5, A3); sourceTree = "<group>";};
A3 = {isa = PBXGroup; children = (A6); name = Products; sourceTree = "<group>";};
A4 = {isa = PBXNativeTarget; name = HgTest; productName = HgTest; productType = "com.apple.product-type.bundle.ui-testing"; productReference = A6; buildConfigurationList = A8; buildPhases = (A9, AA); buildRules = (); dependencies = (); fileSystemSynchronizedGroups = (A5);};
A5 = {isa = PBXFileSystemSynchronizedRootGroup; path = UI; sourceTree = "<group>";};
A6 = {isa = PBXFileReference; explicitFileType = wrapper.cfbundle; includeInIndex = 0; path = HgTest.xctest; sourceTree = BUILT_PRODUCTS_DIR;};
A7 = {isa = XCConfigurationList; buildConfigurations = (AB); defaultConfigurationName = Debug;};
A8 = {isa = XCConfigurationList; buildConfigurations = (AC); defaultConfigurationName = Debug;};
A9 = {isa = PBXSourcesBuildPhase; buildActionMask = 2147483647; files = (); runOnlyForDeploymentPostprocessing = 0;};
AA = {isa = PBXFrameworksBuildPhase; buildActionMask = 2147483647; files = (); runOnlyForDeploymentPostprocessing = 0;};
AB = {isa = XCBuildConfiguration; name = Debug; buildSettings = {SDKROOT = iphoneos; IPHONEOS_DEPLOYMENT_TARGET = 17.0; SWIFT_VERSION = 5.0; ONLY_ACTIVE_ARCH = YES;};};
AC = {isa = XCBuildConfiguration; name = Debug; buildSettings = {PRODUCT_NAME = "$(TARGET_NAME)"; PRODUCT_BUNDLE_IDENTIFIER = %s; GENERATE_INFOPLIST_FILE = YES; CODE_SIGN_STYLE = Automatic; TARGETED_DEVICE_FAMILY = "1,2";};};
}; }
""" % ID


def sh(args, log):
    with open(WORK / log, "w") as f:
        return subprocess.run(args, cwd=WORK, stdout=f, stderr=subprocess.STDOUT).returncode


def build():
    (WORK / "T.xcodeproj").mkdir(parents=True, exist_ok=True)
    (WORK / "UI").mkdir(exist_ok=True)
    (WORK / "T.xcodeproj/project.pbxproj").write_text(PBX)
    shutil.copy(HERE / "T.swift", WORK / "UI/T.swift")
    if sh(["xcodebuild", "build-for-testing", "-project", "T.xcodeproj", "-scheme", "HgTest", "-destination", DEST,
           "-derivedDataPath", "dd", "-allowProvisioningUpdates", f"DEVELOPMENT_TEAM={os.environ['TEAM']}"], "build.log"):
        sys.exit("\n".join(x for x in (WORK / "build.log").read_text().splitlines() if "error:" in x))
    if sh(["xcrun", "devicectl", "device", "install", "app", "--device", IPAD,
           "dd/Build/Products/Debug-iphoneos/HgTest-Runner.app"], "install.log"):
        sys.exit((WORK / "install.log").read_text()[-800:])
    print("裝好了")


def steps(text):
    """「x10 drag 1 2 3 4 900; wait 2」＝分號隔開的這幾個動作做十次。"""
    out = []
    for line in text.splitlines():
        m = re.match(r"x(\d+) (.*)", line)
        out += [s.strip() for s in m[2].split(";")] * int(m[1]) if m else [line]
    return "\n".join(out)


def run(name):
    src = next(p for p in (WORK / "dd/Build/Products").glob("HgTest_*.xctestrun"))
    d = plistlib.loads(src.read_bytes())
    t = d["TestConfigurations"][0]["TestTargets"][0]
    # 自己裝好的直接用：xcodebuild 自己裝會說「Root install style is not supported」
    for k in ("DependentProductPaths", "TestHostPath", "TestBundlePath"):
        t.pop(k, None)
    t.update(UseDestinationArtifacts=True, TestBundleDestinationRelativePath="__TESTHOST__/PlugIns/HgTest.xctest",
             UITargetAppBundleIdentifier="com.apple.mobilesafari")
    t["TestingEnvironmentVariables"]["STEPS"] = steps(sys.stdin.read())
    mine = WORK / "dd/Build/Products/mine.xctestrun"
    mine.write_bytes(plistlib.dumps(d))
    out, res = WORK / name, WORK / f"{name}.xcresult"
    for p in (out, res):
        shutil.rmtree(p, ignore_errors=True)
    sh(["xcodebuild", "test-without-building", "-xctestrun", str(mine), "-destination", DEST,
        "-resultBundlePath", str(res)], f"{name}.log")
    for x in (WORK / f"{name}.log").read_text(errors="ignore").splitlines():
        if re.search("【測】|【樹】|【頁】|rror:|FAILED", x):
            print(x[:4000])
    subprocess.run(["xcrun", "xcresulttool", "export", "attachments", "--path", str(res), "--output-path", str(out)],
                   capture_output=True)
    for t in json.loads((out / "manifest.json").read_text()):
        for a in t["attachments"]:
            n = re.sub(r"_\d+_[0-9A-F-]{36}", "", a["suggestedHumanReadableName"])
            (out / a["exportedFileName"]).rename(out / n)
    print(" ".join(sorted(p.name for p in out.iterdir() if p.suffix != ".json")))


def clean():
    subprocess.run(["xcrun", "devicectl", "device", "uninstall", "app", "--device", IPAD, f"{ID}.xctrunner"])


WORK.mkdir(parents=True, exist_ok=True)
{"build": build, "clean": clean, "run": lambda: run(sys.argv[2])}[sys.argv[1]]()
