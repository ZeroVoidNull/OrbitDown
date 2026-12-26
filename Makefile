.PHONY: install-desktop dev-desktop dev-web test-desktop build-desktop check-desktop dist-desktop check-android dist-android

install-desktop:
	npm --prefix desktop install

dev-desktop:
	npm --prefix desktop run dev

dev-web:
	npm --prefix desktop run dev:web

test-desktop:
	npm --prefix desktop test

build-desktop:
	npm --prefix desktop run build

check-desktop: test-desktop build-desktop

dist-desktop:
	npm --prefix desktop run dist

check-android:
	cd android && ./gradlew testDebugUnitTest assembleDebug

dist-android:
	cd android && ./gradlew testDebugUnitTest assembleRelease bundleRelease
