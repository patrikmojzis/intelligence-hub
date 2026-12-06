(ns metabase.panda-chat.api
  "Authenticated Hub sessions and admin configuration for Panda Chat."
  (:require
   [buddy.sign.jwt :as jwt]
   [metabase.api.common :as api]
   [metabase.api.macros :as api.macros]
   [metabase.panda-chat.settings :as panda.settings]))

(def token-lifetime-seconds 300)

(defn identity-claims
  "Build the exact five-minute identity claim set expected by Panda Chat."
  [user issued-at]
  {:iss   (panda.settings/issuer)
   :aud   (panda.settings/panda-chat-public-key)
   :sub   (str (:id user))
   :name  (or (:common_name user) (:email user))
   :email (:email user)
   :iat   issued-at
   :exp   (+ issued-at token-lifetime-seconds)})

(defn- now-epoch-seconds []
  (quot (System/currentTimeMillis) 1000))

(defn create-session
  "Sign one short-lived authenticated widget session for a Metabase user."
  ([user]
   (create-session user (now-epoch-seconds)))
  ([user issued-at]
   (let [claims (identity-claims user issued-at)]
     {:enabled       true
      :baseUrl       (panda.settings/normalize-service-url (panda.settings/panda-chat-service-url))
      :publicKey     (panda.settings/panda-chat-public-key)
      :issuer        (panda.settings/issuer)
      :identityToken (jwt/sign claims (panda.settings/signing-secret) {:alg :hs256})
      :expiresAt     (:exp claims)})))

(defn- unavailable-response []
  {:status 503
   :body   {:message "Panda Chat is enabled but its encrypted configuration is incomplete."}})

#_{:clj-kondo/ignore [:metabase/validate-defendpoint-has-response-schema]}
(api.macros/defendpoint :post "/session"
  "Create a short-lived Panda Chat identity session for the current user."
  []
  (cond
    (not (panda.settings/panda-chat-enabled)) api/generic-204-no-content
    (not (panda.settings/configuration-valid?)) (unavailable-response)
    :else (create-session @api/*current-user*)))

#_{:clj-kondo/ignore [:metabase/validate-defendpoint-has-response-schema]}
(api.macros/defendpoint :get "/config"
  "Return the admin-safe Panda Chat configuration."
  []
  (api/check-superuser)
  (panda.settings/public-configuration))

#_{:clj-kondo/ignore [:metabase/validate-defendpoint-has-response-schema]}
(api.macros/defendpoint :put "/config"
  "Validate and save the Panda Chat configuration."
  [_route-params
   _query-params
   body :- [:map {:closed true}
            [:enabled boolean?]
            [:baseUrl string?]
            [:publicKey string?]
            [:signingSecret {:optional true} [:maybe string?]]]]
  (api/check-superuser)
  (panda.settings/save-configuration! body))

#_{:clj-kondo/ignore [:metabase/validate-defendpoint-has-response-schema]}
(api.macros/defendpoint :post "/test-session"
  "Create a hidden connection-test session without enabling the live launcher."
  []
  (api/check-superuser)
  (if (panda.settings/configuration-valid?)
    (create-session @api/*current-user*)
    (unavailable-response)))
