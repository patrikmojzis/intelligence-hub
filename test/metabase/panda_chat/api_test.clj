(ns metabase.panda-chat.api-test
  (:require
   [buddy.sign.jwt :as jwt]
   [clojure.test :refer :all]
   [metabase.panda-chat.api :as panda.api]
   [metabase.panda-chat.settings :as panda.settings]
   [metabase.test :as mt]
   [metabase.test.fixtures :as fixtures]
   [metabase.util.encryption :as encryption]))

(use-fixtures :once (fixtures/initialize :db :web-server :test-users))

(deftest identity-claims-and-token-test
  (mt/with-temporary-setting-values [panda.settings/panda-chat-public-key "widget_test"
                                     panda.settings/panda-chat-signing-secret "test-secret-with-at-least-thirty-two-bytes"]
    (let [issued-at (quot (System/currentTimeMillis) 1000)
          user      {:id 42 :common_name "Ada Lovelace" :email "ada@example.com"}
          session   (panda.api/create-session user issued-at)
          claims  (jwt/unsign (:identityToken session)
                              "test-secret-with-at-least-thirty-two-bytes"
                              {:alg :hs256})]
      (is (= {:iss   (panda.settings/issuer)
              :aud   "widget_test"
              :sub   "42"
              :name  "Ada Lovelace"
              :email "ada@example.com"
              :iat   issued-at
              :exp   (+ issued-at 300)}
             claims))
      (is (= (+ issued-at 300) (:expiresAt session)))
      (is (= 300 panda.api/token-lifetime-seconds)))))

(deftest session-endpoint-test
  (testing "requires authentication"
    (is (= "Unauthenticated"
           (mt/client :post 401 "panda-chat-widget/session"))))
  (testing "returns 204 while disabled"
    (mt/with-temporary-setting-values [panda.settings/panda-chat-enabled false]
      (is (nil? (mt/user-http-request :rasta :post 204 "panda-chat-widget/session")))))
  (testing "returns 503 when enabled but incomplete"
    (mt/with-temporary-setting-values [panda.settings/panda-chat-enabled true
                                       panda.settings/panda-chat-public-key ""
                                       panda.settings/panda-chat-signing-secret nil]
      (is (=? {:message string?}
              (mt/user-http-request :rasta :post 503 "panda-chat-widget/session")))))
  (testing "returns a signed session to every authenticated user"
    (mt/with-dynamic-fn-redefs [encryption/default-encryption-enabled? (constantly true)]
      (mt/with-temporary-setting-values [panda.settings/panda-chat-enabled true
                                         panda.settings/panda-chat-service-url "https://chat.salespanda.app"
                                         panda.settings/panda-chat-public-key "widget_test"
                                         panda.settings/panda-chat-signing-secret "test-secret-with-at-least-thirty-two-bytes"]
        (let [response (mt/user-http-request :rasta :post 200 "panda-chat-widget/session")
              claims   (jwt/unsign (:identityToken response)
                                   "test-secret-with-at-least-thirty-two-bytes"
                                   {:alg :hs256})]
          (is (= true (:enabled response)))
          (is (= "widget_test" (:aud claims)))
          (is (= (str (mt/user->id :rasta)) (:sub claims)))
          (is (= 300 (- (:exp claims) (:iat claims)))))))))

(deftest admin-configuration-test
  (testing "non-admins cannot read or change configuration"
    (is (= "You don't have permissions to do that."
           (mt/user-http-request :rasta :get 403 "panda-chat-widget/config"))))
  (testing "the secret is masked and preserved when omitted"
    (mt/with-dynamic-fn-redefs [encryption/default-encryption-enabled? (constantly true)]
      (mt/with-temporary-setting-values [panda.settings/panda-chat-enabled true
                                         panda.settings/panda-chat-service-url "https://chat.salespanda.app"
                                         panda.settings/panda-chat-public-key "widget_test"
                                         panda.settings/panda-chat-signing-secret "test-secret-with-at-least-thirty-two-bytes"]
        (is (=? {:signingSecret "********"
                 :secretConfigured true
                 :issuer string?}
                (mt/user-http-request :crowberto :get 200 "panda-chat-widget/config")))
        (mt/user-http-request :crowberto :put 200 "panda-chat-widget/config"
                              {:enabled false
                               :baseUrl "https://chat.salespanda.app/"
                               :publicKey "widget_next"})
        (is (= "test-secret-with-at-least-thirty-two-bytes"
               (panda.settings/signing-secret)))
        (is (= "widget_next" (panda.settings/panda-chat-public-key))))))
  (testing "activation is refused without MB_ENCRYPTION_SECRET_KEY"
    (mt/with-dynamic-fn-redefs [encryption/default-encryption-enabled? (constantly false)]
      (mt/with-temporary-setting-values [panda.settings/panda-chat-enabled false
                                         panda.settings/panda-chat-public-key "widget_test"
                                         panda.settings/panda-chat-signing-secret "existing-secret"]
        (is (= "Panda Chat requires encryption, a public key, and a signing secret before it can be enabled."
               (mt/user-http-request :crowberto :put 400 "panda-chat-widget/config"
                                     {:enabled true
                                      :baseUrl "https://chat.salespanda.app"
                                      :publicKey "widget_test"})))))))

(deftest exact-https-origin-validation-test
  (are [value expected] (= expected (panda.settings/normalize-service-url value))
    "https://chat.salespanda.app"  "https://chat.salespanda.app"
    "https://chat.salespanda.app/" "https://chat.salespanda.app")
  (are [value] (thrown? clojure.lang.ExceptionInfo (panda.settings/normalize-service-url value))
    "https://chat.salespanda.app:8443"
    "https://chat.salespanda.app.example.com"
    "https://other.example"
    "http://chat.salespanda.app"
    "https://*.salespanda.app"
    "https://chat.salespanda.app/path"
    "https://chat.salespanda.app?query=1"))

(deftest disabled-widget-csp-test
  (mt/with-temporary-setting-values [panda.settings/panda-chat-enabled false]
    (with-redefs [panda.settings/configuration-valid? (constantly true)]
      (is (nil? (panda.settings/csp-origin))))))
